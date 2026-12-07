import { APP_CONFIG } from "@/config/app-config";
import { getAdminDb } from "@/lib/firebase/admin";
import { QuestionExposure, readQuestionExposure, unusedQuestions } from "@/lib/questions/question-exposure";
import { addDaysToDateKey } from "@/lib/scheduling/ist-clock";
import { selectTrainingQuestions, TRAINING_BLUEPRINT_VERSION, TRAINING_LEVELS, type TrainingInventoryGap } from "@/lib/scheduling/training-blueprint";
import type {
  ExamPaperQuestion,
  ExamRecord,
  ProtectedAnswerKey,
  QuestionSourceType,
  SanitizedQuestion,
  SubjectName,
} from "@/types/domain";

const SUBJECT_ORDER: SubjectName[] = ["Physics", "Chemistry", "Botany", "Zoology"];

/**
 * Selects subject questions respecting:
 * 1. Freshness (avoids recently used IDs within last 7 papers)
 * 2. Chapter diversity (round-robin across chapters so no single chapter dominates)
 * 3. Source distribution target (40% PYQ, 30% NCERT-aligned, 20% AI-generated, 10% reinforcement, with graceful fallback)
 * 4. Difficulty distribution target (30% easy, 50% medium, 20% hard, with fallback)
 */
export function pickSubjectQuestions(
  pool: SanitizedQuestion[],
  quota: number,
  recentlyUsedIds: Set<string>
): SanitizedQuestion[] {
  const fresh = pool.filter((q) => !recentlyUsedIds.has(q.id));
  const fallback = pool.filter((q) => recentlyUsedIds.has(q.id));

  // Interleave by chapterId inside fresh & fallback pools for syllabus balance
  const interleaveByChapter = (items: SanitizedQuestion[]): SanitizedQuestion[] => {
    const groups = new Map<string, SanitizedQuestion[]>();
    for (const q of items) {
      const list = groups.get(q.chapterId) ?? [];
      list.push(q);
      groups.set(q.chapterId, list);
    }
    const result: SanitizedQuestion[] = [];
    const queues = Array.from(groups.values());
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const qList of queues) {
        const next = qList.shift();
        if (next) {
          result.push(next);
          progressed = true;
        }
      }
    }
    return result;
  };

  const ordered = [...interleaveByChapter(fresh), ...interleaveByChapter(fallback)];

  const targetEasy = Math.round(quota * APP_CONFIG.exam.difficultyDistribution.easy);
  const targetHard = Math.round(quota * APP_CONFIG.exam.difficultyDistribution.hard);
  const targetMed = quota - targetEasy - targetHard;

  const targetPyq = Math.round(quota * APP_CONFIG.exam.sourceDistribution.pyq);
  const targetNcert = Math.round(quota * APP_CONFIG.exam.sourceDistribution.ncert_aligned);
  const targetAi = Math.round(quota * APP_CONFIG.exam.sourceDistribution.ai_generated);
  const targetReinforce = Math.max(0, quota - targetPyq - targetNcert - targetAi);

  const picked: SanitizedQuestion[] = [];
  const used = new Set<string>();
  const diffCounts = { easy: 0, medium: 0, hard: 0 };
  const diffTargets = { easy: targetEasy, medium: targetMed, hard: targetHard };

  const takeSourceBucket = (sourceType: QuestionSourceType, targetCount: number) => {
    let remaining = targetCount;
    for (const q of ordered) {
      if (picked.length >= quota || remaining <= 0) break;
      if (used.has(q.id) || q.sourceType !== sourceType) continue;
      if (diffCounts[q.difficulty] < diffTargets[q.difficulty]) {
        picked.push(q);
        used.add(q.id);
        diffCounts[q.difficulty] += 1;
        remaining -= 1;
      }
    }
    // Relax difficulty constraint within source bucket if needed
    for (const q of ordered) {
      if (picked.length >= quota || remaining <= 0) break;
      if (!used.has(q.id) && q.sourceType === sourceType) {
        picked.push(q);
        used.add(q.id);
        diffCounts[q.difficulty] += 1;
        remaining -= 1;
      }
    }
  };

  takeSourceBucket("pyq", targetPyq);
  takeSourceBucket("ncert_aligned", targetNcert);
  takeSourceBucket("ai_generated", targetAi);
  takeSourceBucket("personalized_reinforcement", targetReinforce);

  // Fill any remaining quota across available validated sources (e.g. when PYQs are unavailable)
  for (const diff of ["easy", "medium", "hard"] as const) {
    for (const q of ordered) {
      if (picked.length >= quota || diffCounts[diff] >= diffTargets[diff]) break;
      if (!used.has(q.id) && q.difficulty === diff) {
        picked.push(q);
        used.add(q.id);
        diffCounts[diff] += 1;
      }
    }
  }
  for (const q of ordered) {
    if (picked.length >= quota) break;
    if (!used.has(q.id)) {
      picked.push(q);
      used.add(q.id);
    }
  }

  return picked;
}

/**
 * Assembles a 180-question NEET mock paper (45 Physics, 45 Chemistry, 45 Botany, 45 Zoology)
 * from validated auto_accepted / trusted questions and isolates answer keys into examAnswerKeys.
 */
export async function assembleFullNeetExam(params: {
  assignedDate: string;
  isReserve?: boolean;
  freshBooklet?: boolean;
  revision?: boolean;
  dryRun?: boolean;
}): Promise<{ examId: string; status: "published" | "insufficient_inventory" | "preview"; availableCount: number;
  trainingGaps?: TrainingInventoryGap[]; reusedQuestionCount?: number }> {
  const db = getAdminDb();
  const dailyId = "exam_" + params.assignedDate.replaceAll("-", "");
  if ((params.freshBooklet && (params.isReserve || params.revision)) || (params.revision && params.isReserve)) {
    throw new Error("A fresh alternate booklet must be a scheduled training paper.");
  }
  const examId = params.isReserve ? "exam_res_" + params.assignedDate.replaceAll("-", "")
    : params.revision ? dailyId + "_revision" : params.freshBooklet ? dailyId + "_fresh" : dailyId;
  if (params.isReserve || params.revision) {
    const existing = await db.collection("exams").doc(examId).get();
    if (existing.data()?.status === "published") return { examId, status: "published", availableCount: 180 };
  }
  if (params.freshBooklet) {
    const [original, fresh, started] = await Promise.all([
      db.collection("exams").doc(dailyId).get(),
      db.collection("exams").doc(examId).get(),
      db.collection("examAttempts").where("assignedDate", "==", params.assignedDate).get(),
    ]);
    if (fresh.exists) return { examId, status: "published", availableCount: 180 };
    if (original.data()?.status !== "published" || original.data()?.assignedDate !== params.assignedDate ||
        started.docs.some((doc) => Boolean(doc.data().startedAt))) {
      throw new Error("An alternate requires an existing published booklet and an unstarted examination date.");
    }
  }

  // Check if already assembled for this date (idempotency)
  if (!params.isReserve && !params.freshBooklet && !params.revision) {
    const existingSnap = await db
      .collection("exams")
      .where("assignedDate", "==", params.assignedDate)
      .where("isReserve", "==", false)
      .where("status", "==", "published")
      .get();
    const existing = existingSnap.docs.find((doc) => doc.data().paperMode !== "revision");
    if (existing) {
      return {
        examId: existing.id,
        status: "published",
        availableCount: 180,
      };
    }
  }

  const assemblyMarker = db.collection("examAssemblyState").doc("papers");
  const assemblyRevision = Number((await assemblyMarker.get()).data()?.revision ?? 0);
  const [published, quizzes, examAttempts] = await Promise.all([
    db.collection("exams").where("status", "==", "published").select("questions", "assignedDate", "paperMode", "blueprintVersion", "isReserve", "supersedesExamId").get(),
    db.collection("quizAttempts").select("questionIds", "questionHistory").get(),
    db.collection("examAttempts").select("examId", "status", "startedAt", "assignedQuestionIds").get(),
  ]);
  const exposure = await readQuestionExposure(db, quizzes.docs.map((doc) => doc.data()), examAttempts.docs.map((doc) => doc.data()));
  const pastPapers = new QuestionExposure();
  const protectedFuture = new QuestionExposure();
  const superseded = new Set(published.docs.flatMap((doc) => doc.data().supersedesExamId ? [doc.data().supersedesExamId] : []));
  const windowStart = addDaysToDateKey(params.assignedDate, -7);
  const recentFamilies = new Map<string, number>();
  for (const doc of published.docs) {
    const ex = doc.data() as ExamRecord;
    if (ex.paperMode === "revision" && (!params.revision || ex.assignedDate >= params.assignedDate)) continue;
    const recent = ex.assignedDate >= windowStart && ex.assignedDate < params.assignedDate;
    for (const q of ex.questions ?? []) {
      pastPapers.add(q);
      if (!params.revision || (recent && !superseded.has(doc.id))) exposure.add(q);
      if (ex.blueprintVersion === TRAINING_BLUEPRINT_VERSION && ex.assignedDate > params.assignedDate && !superseded.has(doc.id)) protectedFuture.add(q);
      if (q.templateFamily && recent) {
        recentFamilies.set(q.templateFamily, (recentFamilies.get(q.templateFamily) ?? 0) + 1);
      }
    }
  }

  const selectedQuestions: ExamPaperQuestion[] = [];
  const trainingGaps: TrainingInventoryGap[] = [];
  let qNum = 1;
  let totalFound = 0;
  let reusedQuestionCount = 0;

  for (const subject of SUBJECT_ORDER) {
    const baseQuery = db
      .collection("questions")
      .where("validationStatus", "==", "auto_accepted")
      .where("subject", "==", subject);
    const safeQuestions = (items: SanitizedQuestion[]) => unusedQuestions(items.filter((item) =>
      item.options.length === 4 && !("correctOption" in item) && !("explanation" in item)), params.revision ? protectedFuture : exposure);
    const snapshot = await baseQuery.where("estimatedTrainingLevel", "in", [...TRAINING_LEVELS]).get();
    const pool = snapshot.docs.map((doc) => doc.data() as SanitizedQuestion);
    const seenIds = new Set(params.revision ? pool.filter((item) => exposure.has(item)).map(({ id }) => id) : []);
    const allocatedIds = new Set(params.revision ? pool.filter((item) => pastPapers.has(item)).map(({ id }) => id) : []);
    const candidates = safeQuestions(pool);
    let selection = selectTrainingQuestions(candidates, subject, seenIds, recentFamilies, allocatedIds);
    // Only revision papers can use a larger family allowance, while still using distinct stems and keys.
    for (let limit = 3; params.revision && selection.gaps.length && limit <= 4; limit++) {
      selection = selectTrainingQuestions(candidates, subject, seenIds, recentFamilies, allocatedIds, limit);
    }
    const { selected: chosen, gaps } = selection;
    trainingGaps.push(...gaps);
    totalFound += chosen.length;

    for (const item of chosen) {
      if (params.revision && (exposure.has(item) || pastPapers.has(item))) reusedQuestionCount++;
      exposure.add(item);
      if (params.revision) protectedFuture.add(item);
      selectedQuestions.push({
        ...item,
        questionNumber: qNum++,
      });
    }
  }

  if (selectedQuestions.length < 180) {
    return {
      examId: "",
      status: "insufficient_inventory",
      availableCount: totalFound,
      ...(trainingGaps.length ? { trainingGaps } : {}),
    };
  }

  // Fetch protected answer keys for all 180 chosen questions and verify completeness
  const keyMap: Record<string, ProtectedAnswerKey> = {};
  for (let i = 0; i < selectedQuestions.length; i += 30) {
    const slice = selectedQuestions.slice(i, i + 30);
    const refs = slice.map((q) => db.collection("questionAnswerKeys").doc(q.id));
    const snaps = await db.getAll(...refs);
    for (const s of snaps) {
      const key = s.data() as ProtectedAnswerKey | undefined;
      const question = slice.find((item) => item.id === s.id);
      if (key && key.questionId === question?.id && key.questionVersion === question?.version &&
        [1, 2, 3, 4].includes(key.correctOption) && key.explanation?.trim()) {
        keyMap[s.id] = key;
      }
    }
  }

  if (Object.keys(keyMap).length < 180) {
    return {
      examId: "",
      status: "insufficient_inventory",
      availableCount: Object.keys(keyMap).length,
    };
  }
  if (params.dryRun) return { examId, status: "preview", availableCount: selectedQuestions.length, reusedQuestionCount };

  const bookletCode = "NS-" + params.assignedDate.slice(2).replaceAll("-", "") + (params.revision ? "-R" : params.freshBooklet ? "-B" : "-A");
  const now = new Date().toISOString();

  const examDoc: ExamRecord = {
    id: examId,
    assignedDate: params.assignedDate,
    timezone: "Asia/Kolkata",
    blueprintVersion: TRAINING_BLUEPRINT_VERSION,
    paperMode: params.revision ? "revision" : "fresh_benchmark",
    ...(params.revision ? { reusedQuestionCount } : {}),
    bookletCode,
    omrTemplateVersion: APP_CONFIG.omrTemplateVersion,
    ...(params.freshBooklet ? { supersedesExamId: dailyId } : {}),
    totalQuestions: 180,
    totalMarks: 720,
    mainDurationMinutes: 120,
    graceDurationMinutes: 30,
    isReserve: Boolean(params.isReserve),
    status: "published",
    questions: selectedQuestions,
    createdAt: now,
  };

  const examRef = db.collection("exams").doc(examId);
  const keyRef = db.collection("examAnswerKeys").doc(examId);
  const saved = await db.runTransaction(async (transaction) => {
    const [existing, state] = await Promise.all([transaction.get(examRef), transaction.get(assemblyMarker)]);
    if (existing.exists) return true;
    if (Number(state.data()?.revision ?? 0) !== assemblyRevision) return false;
    if (params.freshBooklet) {
      const attempts = await transaction.get(db.collection("examAttempts").where("assignedDate", "==", params.assignedDate));
      if (attempts.docs.some((doc) => Boolean(doc.data().startedAt))) return false;
    }
    const recentQuizzes = await transaction.get(db.collection("quizAttempts").select("questionIds", "questionHistory"));
    if (!params.revision && recentQuizzes.size !== quizzes.size) {
      const latestExposure = await readQuestionExposure(db, recentQuizzes.docs.map((doc) => doc.data()), [], transaction);
      if (selectedQuestions.some((question) => latestExposure.has(question))) return false;
    }
    transaction.set(examRef, examDoc);
    transaction.set(keyRef, { examId, keys: keyMap, createdAt: now });
    transaction.set(assemblyMarker, { revision: assemblyRevision + 1 });
    return true;
  });

  return saved
    ? { examId, status: "published", availableCount: 180, ...(params.revision ? { reusedQuestionCount } : {}) }
    : { examId: "", status: "insufficient_inventory", availableCount: 0 };
}
