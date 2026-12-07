import nextEnv from "@next/env";
import { getApp } from "firebase-admin/app";
import { APP_CONFIG } from "@/config/app-config";
import { getAdminDb } from "@/lib/firebase/admin";
import { playablePublishedPapers, QuestionExposure, readQuestionExposure, unusedQuestions } from "@/lib/questions/question-exposure";
import { getISTParts } from "@/lib/scheduling/ist-clock";
import type { ExamPaperQuestion, ExamRecord, ProtectedAnswerKey, SanitizedQuestion, SubjectName } from "@/types/domain";

async function main() {
  nextEnv.loadEnvConfig(process.cwd());
  const date = getISTParts().dateKey;
  const project = process.argv.find((arg) => arg.startsWith("--project="))?.slice(10);
  const apply = process.argv.includes("--apply");
  const db = getAdminDb();
  const configuredProject = getApp().options.projectId ?? process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!project || project !== configuredProject) throw new Error("Pass the configured --project explicitly.");

  const originalId = `exam_${date.replaceAll("-", "")}`;
  const alternateRef = db.collection("exams").doc(`${originalId}_fresh`);
  const marker = db.collection("examAssemblyState").doc("papers");
  const quizQuery = db.collection("quizAttempts").select("questionIds", "questionHistory");
  const attemptQuery = db.collection("examAttempts").select("examId", "assignedDate", "startedAt", "status", "assignedQuestionIds");
  const [revision, originalSnap, alternate, papers, quizzes, attempts] = await Promise.all([
    marker.get(), db.collection("exams").doc(originalId).get(), alternateRef.get(),
    db.collection("exams").where("status", "==", "published").select("assignedDate", "isReserve", "status", "questions", "supersedesExamId").get(),
    quizQuery.get(), attemptQuery.get(),
  ]);
  if (alternate.exists) {
    console.log(JSON.stringify({ project, date, alreadyPublished: alternateRef.id }));
    return;
  }
  const original = originalSnap.data() as ExamRecord | undefined;
  if (!original || original.status !== "published" || original.assignedDate !== date || original.isReserve ||
      original.blueprintVersion !== "NEET_180_v1" || original.questions.length !== 180) {
    throw new Error("This repair supports an unstarted, published v1 daily paper with 180 questions.");
  }
  if (attempts.docs.some((doc) => doc.get("assignedDate") === date && Boolean(doc.get("startedAt")))) {
    throw new Error("Today's booklet already has a started attempt.");
  }

  const exposure = await readQuestionExposure(db, quizzes.docs.map((doc) => doc.data()), attempts.docs.map((doc) => doc.data()));
  const unavailable = new QuestionExposure();
  const previouslyAllocated = new QuestionExposure();
  const released = papers.docs.map((doc) => ({ ...doc.data(), id: doc.id }) as ExamRecord);
  for (const paper of released) {
    if (paper.id !== originalId) paper.questions.forEach((question) => previouslyAllocated.add(question));
  }
  for (const paper of playablePublishedPapers(released)) {
    if (paper.id !== originalId && (paper.isReserve || paper.assignedDate >= date)) {
      paper.questions.forEach((question) => unavailable.add(question));
    }
  }

  const kept = unusedQuestions(original.questions.filter((question) => !unavailable.has(question)), exposure);
  const keptNumbers = new Set(kept.map((question) => question.questionNumber));
  for (const question of kept) unavailable.add(question);
  const missing = original.questions.filter((question) => !keptNumbers.has(question.questionNumber));
  if (!missing.length) throw new Error("Today's booklet is already eligible without a repair.");

  const subjects = [...new Set(missing.map((question) => question.subject))];
  const bank = await db.collection("questions").where("validationStatus", "==", "auto_accepted").where("subject", "in", subjects).get();
  const pool = unusedQuestions(bank.docs.map((doc) => doc.data() as SanitizedQuestion)
    .filter((question) => question.options.length === 4 && !unavailable.has(question) && !exposure.has(question, true)), exposure);
  const keys = new Map<string, ProtectedAnswerKey>();
  const loadKeys = async (questions: SanitizedQuestion[]) => {
    for (let i = 0; i < questions.length; i += 50) {
      const page = questions.slice(i, i + 50);
      const docs = await db.getAll(...page.map((question) => db.collection("questionAnswerKeys").doc(question.id)));
      const byId = new Map(docs.map((doc) => [doc.id, doc.data() as ProtectedAnswerKey | undefined]));
      for (const question of page) {
        const key = byId.get(question.id);
        if (key?.questionId === question.id && key.questionVersion === question.version && key.deterministicCheckPassed &&
            [1, 2, 3, 4].includes(key.correctOption) && key.explanation?.trim()) keys.set(question.id, key);
      }
    }
  };
  await loadKeys([...kept, ...pool]);
  if (kept.some((question) => !keys.has(question.id))) throw new Error("A retained question failed protected key verification.");

  const replacements = new Map<number, ExamPaperQuestion>();
  const selected = new Map(kept.map((q) => [q.chapterId, 0]));
  for (const question of kept) selected.set(question.chapterId, (selected.get(question.chapterId) ?? 0) + 1);
  const ready = pool.filter((question) => keys.has(question.id));
  for (const requireMatchingDifficulty of [true, false]) {
    for (const old of missing) {
      if (replacements.has(old.questionNumber)) continue;
      const candidates = ready.filter((question) => question.subject === old.subject && !unavailable.has(question) &&
        (!requireMatchingDifficulty || question.difficulty === old.difficulty));
      candidates.sort((a, b) => Number(unavailable.has(a, true)) - Number(unavailable.has(b, true)) ||
        Number(previouslyAllocated.has(a)) - Number(previouslyAllocated.has(b)) ||
        (selected.get(a.chapterId) ?? 0) - (selected.get(b.chapterId) ?? 0) || a.id.localeCompare(b.id));
      const question = candidates[0];
      if (!question) continue;
      unavailable.add(question);
      selected.set(question.chapterId, (selected.get(question.chapterId) ?? 0) + 1);
      replacements.set(old.questionNumber, { ...question, questionNumber: old.questionNumber });
    }
  }
  const gaps = missing.filter((question) => !replacements.has(question.questionNumber));
  const gapsBySubject = Object.fromEntries(subjects.map((subject) => [subject, gaps.filter((question) => question.subject === subject).length]));
  const changesBySubject = Object.fromEntries(subjects.map((subject) => [subject, missing.filter((question) => question.subject === subject).length]));
  console.log(JSON.stringify({ project, date, original: originalId, alternate: alternateRef.id, retained: kept.length,
    changed: changesBySubject, gaps: gapsBySubject, verifiedKeys: kept.length + replacements.size,
    reusedFromUnopenedPapers: [...replacements.values()].filter((question) => previouslyAllocated.has(question)).length,
    difficultySwaps: missing.filter((question) => replacements.has(question.questionNumber) && replacements.get(question.questionNumber)?.difficulty !== question.difficulty).length,
  }));
  if (gaps.length) throw new Error("Insufficient keyed inventory to repair the full booklet.");

  const questions = original.questions.map((question) => replacements.get(question.questionNumber) ?? question);
  const aiReplacements = [...replacements.values()].filter((question) => question.authoredBy === "gemini" || question.sourceType === "ai_generated");
  if (aiReplacements.length) {
    const reviews = await db.getAll(...aiReplacements.map((question) => db.collection("questionValidationRuns").doc(`${question.id}_v1`)));
    const reviewsById = new Map(reviews.map((review) => [review.id, review.data()]));
    if (aiReplacements.some((question) => {
      const review = reviewsById.get(`${question.id}_v1`);
      return !review?.passed || review.validatorOption !== keys.get(question.id)?.correctOption;
    })) throw new Error("A proposed AI replacement failed its stored independent review check.");
  }
  const tracks = Object.entries(APP_CONFIG.exam.subjectQuotas) as Array<[SubjectName, number]>;
  if (unusedQuestions(questions, exposure).length !== 180 || new Set(questions.map((q) => q.questionNumber)).size !== 180 ||
      tracks.some(([subject, count]) => questions.filter((question) => question.subject === subject).length !== count) ||
      questions.some((question) => "correctOption" in question || "explanation" in question)) {
    throw new Error("The proposed booklet failed its freshness, track count, or answer separation check.");
  }
  if (!apply) return;

  const now = new Date().toISOString();
  const exam: ExamRecord = { ...original, id: alternateRef.id, supersedesExamId: originalId,
    bookletCode: original.bookletCode.replace(/-A$/, "-B"), questions, createdAt: now };
  const answerKeys = Object.fromEntries(questions.map((question) => [question.id, keys.get(question.id)!]));
  await db.runTransaction(async (tx) => {
    const [current, existing, newQuizzes, newAttempts] = await Promise.all([
      tx.get(marker), tx.get(alternateRef), tx.get(quizQuery), tx.get(attemptQuery),
    ]);
    if (existing.exists || current.get("revision") !== revision.get("revision") || newQuizzes.size !== quizzes.size ||
        newAttempts.size !== attempts.size || newAttempts.docs.some((doc) => doc.get("assignedDate") === date && Boolean(doc.get("startedAt")))) {
      throw new Error("Paper allocations or student exposure changed. Run the preview again.");
    }
    tx.create(alternateRef, exam);
    tx.create(db.collection("examAnswerKeys").doc(exam.id), { examId: exam.id, keys: answerKeys, createdAt: now });
    tx.set(marker, { revision: Number(revision.get("revision") ?? 0) + 1 });
  });
  console.log(JSON.stringify({ published: exam.id, booklet: exam.bookletCode, questionCount: questions.length }));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Daily paper repair failed.");
  process.exitCode = 1;
});
