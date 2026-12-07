import type { DocumentData, Firestore, Transaction } from "firebase-admin/firestore";
import type { ExamRecord, SanitizedQuestion } from "@/types/domain";
import { isNearDuplicate, normalizeQuestionText } from "@/lib/validation/duplicate-detector";

export type QuestionIdentity = Pick<SanitizedQuestion, "id" | "fingerprint" | "stem" | "chapterId">;

export class QuestionExposure {
  private readonly ids = new Set<string>();
  private readonly fingerprints = new Set<string>();
  private readonly stems = new Set<string>();
  private readonly chapterStems = new Map<string, string[]>();

  addId(id: string) {
    this.ids.add(id);
  }

  add(question: QuestionIdentity) {
    this.addId(question.id);
    if (question.fingerprint) this.fingerprints.add(question.fingerprint);
    const normalized = normalizeQuestionText(question.stem);
    if (normalized) {
      if (!this.stems.has(normalized)) {
        const stems = this.chapterStems.get(question.chapterId) ?? [];
        stems.push(question.stem);
        this.chapterStems.set(question.chapterId, stems);
      }
      this.stems.add(normalized);
    }
  }

  has(question: QuestionIdentity, checkSimilar = false) {
    return this.ids.has(question.id) ||
      Boolean(question.fingerprint && this.fingerprints.has(question.fingerprint)) ||
      this.stems.has(normalizeQuestionText(question.stem)) ||
      (checkSimilar && isNearDuplicate(question.stem, this.chapterStems.get(question.chapterId) ?? [], 0.86));
  }
}

export function questionExposureMarker(db: Firestore, studentId: string) {
  return db.collection("studentQuestionHistory").doc(studentId);
}

export function unusedQuestions<T extends SanitizedQuestion>(pool: readonly T[], exposure: QuestionExposure) {
  const selected = new QuestionExposure();
  return pool.filter((question) => {
    if (exposure.has(question) || selected.has(question)) return false;
    selected.add(question);
    return true;
  });
}

export async function readQuestionExposure(
  db: Firestore,
  quizzes: readonly DocumentData[],
  attempts: readonly DocumentData[],
  tx?: Transaction,
) {
  const exposure = new QuestionExposure();
  const legacyIds = new Set<string>();
  const snapshotIds = new Set<string>();
  for (const quiz of quizzes) {
    for (const question of (quiz.questionHistory ?? []) as QuestionIdentity[]) {
      exposure.add(question);
      if (question.stem) snapshotIds.add(question.id);
    }
    for (const id of (quiz.questionIds ?? []) as string[]) {
      exposure.addId(id);
      legacyIds.add(id);
    }
  }
  const examIds = new Set<string>();
  for (const attempt of attempts) {
    if (attempt.status === "skipped" || attempt.status === "available" || attempt.status === "scheduled") continue;
    const assignedIds = (attempt.assignedQuestionIds ?? []) as string[];
    if (["missed", "excused", "failed"].includes(attempt.status) && !attempt.startedAt && !assignedIds.length) continue;
    for (const id of assignedIds) {
      exposure.addId(id);
      legacyIds.add(id);
    }
    if (attempt.examId) examIds.add(attempt.examId);
  }

  const examRefs = Array.from(examIds, (id) => db.collection("exams").doc(id));
  for (let i = 0; i < examRefs.length; i += 100) {
    const slice = examRefs.slice(i, i + 100);
    const docs = tx ? await tx.getAll(...slice) : await db.getAll(...slice);
    for (const doc of docs) {
      for (const question of (doc.data() as ExamRecord | undefined)?.questions ?? []) {
        exposure.add(question);
        if (question.stem) snapshotIds.add(question.id);
      }
    }
  }
  const questionRefs = Array.from(legacyIds).filter((id) => !snapshotIds.has(id))
    .map((id) => db.collection("questions").doc(id));
  for (let i = 0; i < questionRefs.length; i += 100) {
    const slice = questionRefs.slice(i, i + 100);
    const docs = tx ? await tx.getAll(...slice) : await db.getAll(...slice);
    for (const doc of docs) {
      const data = doc.data();
      if (typeof data?.stem === "string") exposure.add(data as QuestionIdentity);
    }
  }
  return exposure;
}

export async function readStudentQuestionExposure(db: Firestore, studentId: string, tx?: Transaction) {
  const quizzes = db.collection("quizAttempts").where("studentId", "==", studentId).select("questionIds", "questionHistory");
  const attempts = db.collection("examAttempts").where("studentId", "==", studentId).select("examId", "status", "startedAt", "assignedQuestionIds");
  const [quizSnap, attemptSnap] = await Promise.all([
    tx ? tx.get(quizzes) : quizzes.get(),
    tx ? tx.get(attempts) : attempts.get(),
  ]);
  return readQuestionExposure(db, quizSnap.docs.map((doc) => doc.data()), attemptSnap.docs.map((doc) => doc.data()), tx);
}

export async function readReservedQuestionExposure(db: Firestore, dateKey: string, tx?: Transaction) {
  const exams = db.collection("exams");
  const upcoming = exams.where("assignedDate", ">=", dateKey).select("status", "supersedesExamId", "questions", "paperMode");
  const reserves = exams.where("isReserve", "==", true).select("status", "supersedesExamId", "questions", "paperMode");
  const [days, backup] = await Promise.all([tx ? tx.get(upcoming) : upcoming.get(), tx ? tx.get(reserves) : reserves.get()]);
  const snapshots = new Map([...days.docs, ...backup.docs].map((doc) => [doc.id, doc]));
  const published = [...snapshots.values()].map((doc) => ({ ...doc.data(), id: doc.id }) as ExamRecord);
  const exposure = new QuestionExposure();
  const candidates = playablePublishedPapers(published).filter((paper) => paper.paperMode !== "revision");
  if (!candidates.length) return exposure;

  const refs = candidates.map((paper) => db.collection("examAvailability").doc(paper.id));
  const availability = tx ? await tx.getAll(...refs) : await db.getAll(...refs);
  for (const [index, paper] of candidates.entries()) {
    if (availability[index].data()?.withholdNewStarts === true) continue;
    for (const question of paper.questions ?? []) exposure.add(question);
  }
  return exposure;
}

export function playablePublishedPapers(papers: readonly ExamRecord[]) {
  const published = papers.filter((paper) => paper.status === "published");
  const superseded = new Set(published.map((paper) => paper.supersedesExamId).filter(Boolean));
  return published.filter((paper) => !superseded.has(paper.id));
}
