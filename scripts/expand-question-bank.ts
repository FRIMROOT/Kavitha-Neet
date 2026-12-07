import nextEnv from "@next/env";
import { getApp } from "firebase-admin/app";
import { PDFDocument } from "pdf-lib";
import { setTimeout as delay } from "node:timers/promises";
import { getChapterById } from "@/config/syllabus";
import { OFFICIAL_TOPICS } from "@/config/syllabus-2026";
import { findScopeExclusion } from "@/config/syllabus-2026/scope";
import { calibrateLegacyQuestions } from "@/lib/ai/exam/calibrate-legacy-questions";
import { createNumericalInventory } from "@/lib/ai/exam/numerical-templates";
import { generateAndValidateQuestionBatch, hasAnswerLeakage, hasConsistentExplanationAndKey, verifyFourDistinctOptions } from "@/lib/ai/exam/question-factory";
import { validateDiagramSpec } from "@/lib/diagrams/diagram-validator";
import { getAdminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { generateQuestionBookletPdf } from "@/lib/exams/question-booklet-pdf";
import { generateStandardOMRPdf } from "@/lib/omr/omr-pdf-generator";
import { QuestionExposure, readQuestionExposure, unusedQuestions } from "@/lib/questions/question-exposure";
import { seedNumericalInventory } from "@/lib/firebase/seed-numerical-inventory";
import { assembleFullNeetExam } from "@/lib/scheduling/exam-assembler";
import { addDaysToDateKey, getISTParts } from "@/lib/scheduling/ist-clock";
import { selectTrainingQuestions, TRAINING_BLUEPRINT_VERSION, TRAINING_LEVELS, TRAINING_QUOTAS } from "@/lib/scheduling/training-blueprint";
import type { ExamRecord, ProtectedAnswerKey, SanitizedQuestion, SubjectName, TrainingLevel } from "@/types/domain";

type BatchPlan = { topicId: string; level: TrainingLevel; count: number };

async function inspectFreshness() {
  const db = getAdminDb();
  const [paperSnap, quizSnap, attemptSnap, bank] = await Promise.all([
    db.collection("exams").where("status", "==", "published").get(),
    db.collection("quizAttempts").select("questionIds", "questionHistory").get(),
    db.collection("examAttempts").select("examId", "status", "startedAt", "assignedQuestionIds").get(),
    db.collection("questions").where("validationStatus", "==", "auto_accepted").get(),
  ]);
  const quizzes = quizSnap.docs.map((doc) => doc.data());
  const attempts = attemptSnap.docs.map((doc) => doc.data());
  const [quizExposure, examExposure] = await Promise.all([
    readQuestionExposure(db, quizzes, []),
    readQuestionExposure(db, [], attempts),
  ]);
  const papers = paperSnap.docs.map((doc) => doc.data() as ExamRecord)
    .sort((a, b) => a.assignedDate.localeCompare(b.assignedDate));
  const earlierPapers = new QuestionExposure();
  const benchmarkPapers = new QuestionExposure();
  const paperOverlaps = papers.map((paper) => {
    const previousPaperOverlap = paper.questions.filter((q) => earlierPapers.has(q)).length;
    const exposureOverlap = paper.questions.filter((q) => quizExposure.has(q) || examExposure.has(q)).length;
    for (const question of paper.questions) {
      earlierPapers.add(question);
      if (paper.paperMode !== "revision") benchmarkPapers.add(question);
    }
    return { date: paper.assignedDate, booklet: paper.bookletCode, paperMode: paper.paperMode ?? null, previousPaperOverlap, exposureOverlap };
  });
  const unused = unusedQuestions(bank.docs.map((doc) => doc.data() as SanitizedQuestion)
    .filter((question) => !quizExposure.has(question) && !examExposure.has(question)), benchmarkPapers);
  const keyed: SanitizedQuestion[] = [];
  for (let i = 0; i < unused.length; i += 50) {
    const candidates = unused.slice(i, i + 50);
    const keys = await db.getAll(...candidates.map(({ id }) => db.collection("questionAnswerKeys").doc(id)));
    const byId = new Map(keys.map((doc) => [doc.id, doc.data() as ProtectedAnswerKey | undefined]));
    for (const question of candidates) {
      const key = byId.get(question.id);
      if (key?.questionId === question.id && key.questionVersion === question.version &&
          [1, 2, 3, 4].includes(key.correctOption) && key.explanation?.trim()) keyed.push(question);
    }
  }
  const mockGaps = Object.keys(TRAINING_QUOTAS).flatMap((subject) =>
    selectTrainingQuestions(keyed, subject as SubjectName, new Set()).gaps,
  );
  return {
    eligible: bank.size, unallocatedDistinct: unused.length, recordedQuizAttempts: quizSnap.size,
    recordedExamAttempts: attemptSnap.size, paperOverlaps, mockGaps,
    newTrainingPaperSelectable: 180 - mockGaps.reduce((total, gap) => total + gap.needed - gap.available, 0),
  };
}

async function verifyPublishedBatch(topicId: string, chapterId: string, ids: readonly string[]) {
  if (ids.length === 0) return 0;
  const db = getAdminDb();
  const [questions, keys, reviews] = await Promise.all([
    db.getAll(...ids.map((id) => db.collection("questions").doc(id))),
    db.getAll(...ids.map((id) => db.collection("questionAnswerKeys").doc(id))),
    db.getAll(...ids.map((id) => db.collection("questionValidationRuns").doc(id + "_v1"))),
  ]);
  const questionById = new Map(questions.map((doc) => [doc.id, doc.data() as SanitizedQuestion | undefined]));
  const keyById = new Map(keys.map((doc) => [doc.id, doc.data() as ProtectedAnswerKey | undefined]));
  const reviewById = new Map(reviews.map((doc) => [doc.id, doc.data()]));
  for (const id of ids) {
    const question = questionById.get(id);
    const key = keyById.get(id);
    const review = reviewById.get(id + "_v1");
    if (!question || question.topicId !== topicId || question.chapterId !== chapterId ||
        question.validationStatus !== "auto_accepted" || !question.estimatedTrainingLevel ||
        "correctOption" in question ||
        !key || key.questionId !== id || key.questionVersion !== question.version ||
        !key.deterministicCheckPassed || !review?.passed || review.validatorOption !== key.correctOption ||
        review.generatorOption !== key.correctOption) {
      throw new Error("Read-back verification failed for a published question in " + topicId + ".");
    }
  }
  return ids.length;
}

async function inspectPaper(date: string, fresh = false, verifyFreshness = fresh, revision = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Use --verify-paper=YYYY-MM-DD.");
  const id = "exam_" + date.replaceAll("-", "") + (revision ? "_revision" : fresh ? "_fresh" : "");
  const db = getAdminDb();
  const [snapshot, protectedKeys] = await Promise.all([
    db.collection("exams").doc(id).get(), db.collection("examAnswerKeys").doc(id).get(),
  ]);
  const exam = snapshot.data() as ExamRecord | undefined;
  if (!exam || exam.status !== "published") throw new Error("Published paper not found for " + date + ".");
  if (revision !== (exam.paperMode === "revision")) throw new Error("The requested paper mode does not match the snapshot.");
  const keys = protectedKeys.get("keys") as Record<string, ProtectedAnswerKey> | undefined;
  const uniqueQuestions = new Set(exam.questions.map(({ id }) => id)).size;
  const uniqueFingerprints = new Set(exam.questions.map(({ fingerprint }) => fingerprint)).size;
  const validKeys = exam.questions.filter((q) => {
    const key = keys?.[q.id];
    return key?.questionId === q.id && key.questionVersion === q.version && [1, 2, 3, 4].includes(key.correctOption);
  }).length;
  const trackCounts = Object.fromEntries(Object.keys(TRAINING_QUOTAS).map((track) => [track, exam.questions.filter(({ subject }) => subject === track).length]));
  const levelCounts = TRAINING_LEVELS.map((level) => exam.questions.filter(({ estimatedTrainingLevel }) => estimatedTrainingLevel === level).length);
  const pdf = await PDFDocument.load(await generateQuestionBookletPdf(exam));
  let freshness;
  if (verifyFreshness) {
    const [papers, quizzes, attempts, original] = await Promise.all([
      db.collection("exams").where("status", "==", "published").select("questions", "paperMode").get(),
      db.collection("quizAttempts").select("questionIds", "questionHistory").get(),
      db.collection("examAttempts").select("examId", "status", "startedAt", "assignedQuestionIds").get(),
      db.collection("exams").doc("exam_" + date.replaceAll("-", "")).get(),
    ]);
    const previous = new QuestionExposure();
    for (const doc of papers.docs) {
      if (doc.id !== id && doc.data().paperMode !== "revision") for (const question of (doc.data() as ExamRecord).questions) previous.add(question);
    }
    const seen = await readQuestionExposure(db, quizzes.docs.map((doc) => doc.data()), attempts.docs.map((doc) => doc.data()).filter((attempt) => attempt.examId !== id));
    const earlierPaperRepeats = exam.questions.filter((question) => previous.has(question)).length;
    const alreadyAssigned = exam.questions.filter((question) => seen.has(question)).length;
    const uniqueStems = unusedQuestions(exam.questions, new QuestionExposure()).length;
    const sequential = exam.questions.every((question, index) => question.questionNumber === index + 1);
    const subjectLevelCounts = Object.fromEntries(Object.keys(TRAINING_QUOTAS).map((subject) =>
      [subject, Object.fromEntries(TRAINING_LEVELS.map((level) =>
        [level, exam.questions.filter((q) => q.subject === subject && q.estimatedTrainingLevel === level).length])),
    ]));
    let matchingBankKeys = 0;
    let independentlyReviewedNewQuestions = 0;
    const addedQuestions = exam.questions.filter((q) => q.id.startsWith("q_fresh_"));
    for (let i = 0; i < addedQuestions.length; i += 30) {
      const slice = addedQuestions.slice(i, i + 30);
      const reviewDocs = await db.getAll(...slice.map((q) => db.collection("questionValidationRuns").doc(q.id + "_v1")));
      independentlyReviewedNewQuestions += reviewDocs.filter((doc) => {
        const review = doc.data();
        return review?.passed === true && review.validatorOption === keys?.[review.questionId]?.correctOption &&
          review.generatorOption === review.validatorOption;
      }).length;
    }
    for (let i = 0; i < exam.questions.length; i += 30) {
      const slice = exam.questions.slice(i, i + 30);
      const bankKeys = await db.getAll(...slice.map((q) => db.collection("questionAnswerKeys").doc(q.id)));
      const versions = new Map(slice.map((q) => [q.id, q.version]));
      matchingBankKeys += bankKeys.filter((doc) => {
        const key = doc.data() as ProtectedAnswerKey | undefined;
        return key?.questionId === doc.id && key.questionVersion === versions.get(doc.id) &&
          key.correctOption === keys?.[doc.id]?.correctOption && Boolean(key.explanation?.trim());
      }).length;
    }
    const omr = await PDFDocument.load(await generateStandardOMRPdf({
      examId: id, bookletCode: exam.bookletCode, studentName: "Student", assignedDate: exam.assignedDate,
    }));
    const quotasMatch = Object.entries(TRAINING_QUOTAS).every(([subject, quotas]) =>
      TRAINING_LEVELS.every((level) => subjectLevelCounts[subject][level] === quotas[level]));
    freshness = { earlierPaperRepeats, alreadyAssigned, uniqueStems, sequential, subjectLevelCounts, matchingBankKeys,
      newQuestionsInPaper: addedQuestions.length, independentlyReviewedNewQuestions,
      omrPages: omr.getPageCount(), ...(fresh ? { priorBookletPreserved: original.exists && exam.supersedesExamId === original.id } : {}) };
    if (Number(exam.questions.length) !== 180 || uniqueQuestions !== 180 || uniqueFingerprints !== 180 ||
        uniqueStems !== 180 || validKeys !== 180 || matchingBankKeys !== 180 || !sequential ||
        independentlyReviewedNewQuestions !== addedQuestions.length ||
        (!revision && (earlierPaperRepeats || alreadyAssigned)) || !quotasMatch || (fresh && !freshness.priorBookletPreserved) || omr.getPageCount() !== 1 ||
        exam.blueprintVersion !== TRAINING_BLUEPRINT_VERSION || exam.totalMarks !== 720 ||
        exam.mainDurationMinutes !== 120 || exam.graceDurationMinutes !== 30) {
      throw new Error("Booklet failed verification: " + JSON.stringify(freshness));
    }
  }
  return {
    id, bookletCode: exam.bookletCode, blueprintVersion: exam.blueprintVersion, totalQuestions: exam.totalQuestions, totalMarks: exam.totalMarks,
    paperMode: exam.paperMode ?? null, reusedQuestionCount: exam.reusedQuestionCount ?? 0,
    mainDurationMinutes: exam.mainDurationMinutes, graceDurationMinutes: exam.graceDurationMinutes, actualQuestionCount: exam.questions.length,
    uniqueQuestions, uniqueFingerprints, validKeys, trackCounts, levelCounts, pdfPages: pdf.getPageCount(), ...freshness,
  };
}

async function inspectLegacy(questions: readonly SanitizedQuestion[]) {
  const db = getAdminDb();
  const legacy = questions.filter((question) => !question.authoredBy);
  const [keys, reviews] = legacy.length ? await Promise.all([
    db.getAll(...legacy.map((question) => db.collection("questionAnswerKeys").doc(question.id))),
    db.getAll(...legacy.map((question) => db.collection("questionValidationRuns").doc(question.id + "_legacy_training_v1"))),
  ]) : [[], []];
  const keysById = new Map(keys.map((key) => [key.id, key.data() as ProtectedAnswerKey | undefined]));
  const mapped = legacy.filter((question) => question.topicId && question.estimatedTrainingLevel);
  const flags: Record<string, number> = {};
  const flagged = [];
  for (const q of legacy) {
    const chapter = getChapterById(q.chapterId);
    const key = keysById.get(q.id);
    const correctKey = key?.questionId === q.id && key.questionVersion === q.version &&
      [1, 2, 3, 4].includes(key.correctOption) && Boolean(key.explanation?.trim());
    const knownScope = findScopeExclusion(chapter?.officialUnitIds ?? [], [q.stem, q.topic, q.assertionText, q.reasonText].filter(Boolean).join(" "));
    const errors = {
      missingChapter: !chapter,
      invalidOptions: !Array.isArray(q.options) || !verifyFourDistinctOptions(q.options),
      exposedAnswer: hasAnswerLeakage(q.stem),
      unsupportedDiagram: !validateDiagramSpec(q.diagramSpec).valid || Boolean(q.options?.some(({ diagramSpec }) => !validateDiagramSpec(diagramSpec).valid)),
      excludedFromSyllabus: Boolean(knownScope),
      missingOrInvalidKey: !correctKey,
      inconsistentExplanation: Boolean(correctKey && key && !hasConsistentExplanationAndKey(key).consistent),
    };
    const reasons = Object.keys(errors).filter((flag) => errors[flag as keyof typeof errors]);
    for (const reason of reasons) flags[reason] = (flags[reason] ?? 0) + 1;
    if (reasons.length) flagged.push({ id: q.id, chapterId: q.chapterId, reasons });
  }
  const failed = reviews.filter((review) => review.exists && review.get("passed") === false);
  return {
    checked: legacy.length, mapped: mapped.length, flagged: flagged.length, flags, items: flagged,
    independent: {
      reviewed: reviews.filter((review) => review.exists).length,
      failed: failed.length,
      differentSolverAnswer: failed.filter((review) => review.get("storedOption") !== review.get("solverOption")).length,
    },
  };
}

async function inspectBank(includeLegacy = false) {
  const db = getAdminDb();
  const accepted = await db.collection("questions").where("validationStatus", "==", "auto_accepted").get();
  const questions = accepted.docs.map((doc) => doc.data() as SanitizedQuestion);
  const officialChapters = new Map(OFFICIAL_TOPICS.map((topic) => [topic.id, topic.chapterId]));
  const candidates = questions.filter((q) =>
    q.topicId && officialChapters.get(q.topicId) === q.chapterId && q.estimatedTrainingLevel,
  );
  const keyVersions = new Map<string, number>();
  for (let i = 0; i < candidates.length; i += 50) {
    const keys = await db.getAll(...candidates.slice(i, i + 50).map((q) => db.collection("questionAnswerKeys").doc(q.id)));
    for (const key of keys) {
      const data = key.data() as ProtectedAnswerKey | undefined;
      if (data?.questionId === key.id && [1, 2, 3, 4].includes(data.correctOption) && data.explanation?.trim()) {
        keyVersions.set(key.id, data.questionVersion);
      }
    }
  }
  const ready = candidates.filter((q) => keyVersions.get(q.id) === q.version);
  const tracks = Object.keys(TRAINING_QUOTAS) as SubjectName[];
  const blueprint = Object.fromEntries(tracks.map((subject) => {
    const { selected, gaps } = selectTrainingQuestions(ready, subject, new Set());
    const available = Object.fromEntries(TRAINING_LEVELS.map((level) => [level, ready.filter((q) => q.subject === subject && q.estimatedTrainingLevel === level).length]));
    return [subject, { accepted: questions.filter((q) => q.subject === subject).length, available, selectable: selected.length, gaps }];
  }));
  const coveredTopics = new Set(ready.map((question) => question.topicId));
  const numerical = createNumericalInventory(new Date().toISOString());
  const acceptedIds = new Set(accepted.docs.map((doc) => doc.id));
  const missingNumericalRefs = numerical.filter(({ question }) => !acceptedIds.has(question.id))
    .map(({ question }) => db.collection("questions").doc(question.id));
  const numericalRecords = missingNumericalRefs.length ? await db.getAll(...missingNumericalRefs) : [];
  return {
    accepted: accepted.size,
    mappedAndKeyed: ready.length,
    coveredTopics: coveredTopics.size,
    uncoveredTopics: OFFICIAL_TOPICS.filter((topic) => !coveredTopics.has(topic.id)).map(({ id }) => id),
    withDiagrams: ready.filter((q) => q.diagramSpec || q.options.some((option) => option.diagramSpec)).length,
    numericalPending: numericalRecords.filter((doc) => !doc.exists).length,
    selectable: Object.values(blueprint).reduce((total, track) => total + track.selectable, 0),
    blueprint,
    ...(includeLegacy ? { legacy: await inspectLegacy(questions) } : {}),
  };
}

async function countAccepted() {
  const snapshot = await getAdminDb().collection("questions").where("validationStatus", "==", "auto_accepted").count().get();
  return snapshot.data().count;
}

async function main() {
  nextEnv.loadEnvConfig(process.cwd());
  const args = process.argv.slice(2);
  if (!isFirebaseAdminConfigured()) throw new Error("Firebase Admin is not configured.");
  getAdminDb();
  const project = getApp().options.projectId ?? process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const expectedProject = args.find((arg) => arg.startsWith("--project="))?.slice("--project=".length);
  if (!project || project !== expectedProject) {
    throw new Error("Provide --project=<configured Firebase project> to inspect or expand the bank.");
  }
  if (args.includes("--audit-freshness")) {
    if (args.includes("--apply")) throw new Error("Freshness audit is read-only.");
    console.log(JSON.stringify({ project, ...await inspectFreshness() }, null, 2));
    return;
  }
  const freshDate = args.find((arg) => arg.startsWith("--publish-fresh-paper="))?.slice("--publish-fresh-paper=".length);
  if (freshDate) {
    if (!args.includes("--apply") || !/^\d{4}-\d{2}-\d{2}$/.test(freshDate)) {
      throw new Error("Use --apply --publish-fresh-paper=YYYY-MM-DD.");
    }
    const published = await assembleFullNeetExam({ assignedDate: freshDate, freshBooklet: true });
    if (published.status !== "published") throw new Error("Fresh paper could not be assembled: " + JSON.stringify(published));
    console.log(JSON.stringify({ project, ...await inspectPaper(freshDate, true) }, null, 2));
    return;
  }
  const verifyFresh = args.find((arg) => arg.startsWith("--verify-fresh-paper="))?.slice("--verify-fresh-paper=".length);
  const verifyRevision = args.find((arg) => arg.startsWith("--verify-revision="))?.slice("--verify-revision=".length);
  if (verifyRevision) {
    console.log(JSON.stringify({ project, ...await inspectPaper(verifyRevision, false, true, true) }, null, 2));
    return;
  }
  if (verifyFresh) {
    console.log(JSON.stringify({ project, ...await inspectPaper(verifyFresh, true) }, null, 2));
    return;
  }
  const verifyNew = args.find((arg) => arg.startsWith("--verify-new-paper="))?.slice("--verify-new-paper=".length);
  if (verifyNew) {
    console.log(JSON.stringify({ project, ...await inspectPaper(verifyNew, false, true) }, null, 2));
    return;
  }
  const verifyPaper = args.find((arg) => arg.startsWith("--verify-paper="))?.slice("--verify-paper=".length);
  if (verifyPaper) {
    console.log(JSON.stringify({ project, ...await inspectPaper(verifyPaper) }, null, 2));
    return;
  }
  const apply = args.includes("--apply");
  const benchmark = args.includes("--benchmark");
  const auditLegacy = args.includes("--audit-legacy");
  const verifyBank = args.includes("--verify-bank") || auditLegacy;
  const zeroTopicsOnly = args.includes("--zero-topics-only");
  if (apply && benchmark) throw new Error("Benchmark mode cannot be combined with --apply.");
  const seed = args.includes("--seed-numerical");
  const nextDate = args.includes("--publish-next-training") ? addDaysToDateKey(getISTParts().dateKey, 1) : undefined;
  const pace = Number(args.find((arg) => arg.startsWith("--pace-ms="))?.slice("--pace-ms=".length) ?? 0);
  if (!Number.isInteger(pace) || pace < 0 || pace > 60000) throw new Error("Use --pace-ms between 0 and 60000.");
  const calibration = args.filter((arg) => arg.startsWith("--calibrate=")).map((arg) => {
    const [chapterId, countText] = arg.slice("--calibrate=".length).split(":");
    const count = Number(countText);
    if (!getChapterById(chapterId) || !Number.isInteger(count) || count < 1 || count > 8) {
      throw new Error("Calibration format is --calibrate=<known chapter id>:<count 1-8>.");
    }
    return { chapterId, count };
  });
  const batchArgs = args.filter((arg) => arg.startsWith("--batch=")).map((arg): BatchPlan => {
    const [topicId, levelText, countText] = arg.slice("--batch=".length).split(":");
    const level = Number(levelText) as TrainingLevel;
    const count = Number(countText);
    if (!topicId || !TRAINING_LEVELS.includes(level) || !Number.isInteger(count) || count < 1 || count > 5) {
      throw new Error("Batch format is --batch=<official topic id>:<level 1-5>:<count 1-5>.");
    }
    return { topicId, level, count };
  });
  if (batchArgs.length + calibration.length > 12) throw new Error("Run at most 12 explicitly scoped batches at a time.");
  if (zeroTopicsOnly &&
      (benchmark || seed || calibration.length || nextDate || !batchArgs.length ||
        new Set(batchArgs.map(({ topicId }) => topicId)).size !== batchArgs.length ||
        batchArgs.reduce((total, { count }) => total + count, 0) > 24)) {
    throw new Error("Zero-topic mode requires distinct topic batches totalling 1–24 candidates and no other operations.");
  }

  const { NEET_SYLLABUS } = await import("@/config/syllabus");
  const planned = batchArgs.map((plan) => {
    const metadata = NEET_SYLLABUS.find((c) => c.officialTopics.some(({ id }) => id === plan.topicId));
    const chapter = metadata && getChapterById(metadata.id);
    if (!chapter) throw new Error(`Unknown official topic: ${plan.topicId}`);
    return { ...plan, chapter };
  });
  if (benchmark && (seed || calibration.length || nextDate || planned.length > 6 || planned.some(({ count }) => count > 3))) {
    throw new Error("Benchmark mode permits up to six generation batches of at most three candidates each.");
  }
  const preview = !apply && !benchmark;
  const inventory = preview && verifyBank ? await inspectBank(auditLegacy) : { accepted: await countAccepted() };
  console.log(JSON.stringify({ mode: benchmark ? "benchmark" : apply ? "apply" : "preview", project, seed, calibration, planned: batchArgs, nextDate, ...inventory }));
  if (preview) return;
  if (seed) console.log(JSON.stringify({ numericalQuestionsInserted: await seedNumericalInventory() }));

  const quotaError = /429|resource_exhausted|capacity reached|daily internal request budget|deferred .*task/i;
  for (const [index, plan] of calibration.entries()) {
    if (index > 0 && pace) await delay(pace);
    try {
      console.log(JSON.stringify({ chapterId: plan.chapterId, ...await calibrateLegacyQuestions(plan.chapterId, plan.count) }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Legacy calibration failed";
      console.log(JSON.stringify({ chapterId: plan.chapterId, error: message.slice(0, 225) }));
      if (quotaError.test(message)) {
        console.log(JSON.stringify({ mode: "result", stopped: "quota" }));
        return;
      }
    }
  }

  for (const [index, batch] of planned.entries()) {
    if ((calibration.length || index > 0) && pace) await delay(pace);
    if (zeroTopicsOnly) {
      const existing = await getAdminDb().collection("questions").where("topicId", "==", batch.topicId)
        .select("chapterId", "validationStatus").get();
      if (existing.docs.some((doc) => doc.get("chapterId") === batch.chapter.id && doc.get("validationStatus") === "auto_accepted")) {
        console.log(JSON.stringify({ topicId: batch.topicId, skipped: "Topic already has eligible questions." }));
        continue;
      }
    }
    let result: Awaited<ReturnType<typeof generateAndValidateQuestionBatch>>;
    try {
      result = await generateAndValidateQuestionBatch({
        engine: "exam", chapter: batch.chapter, topicId: batch.topicId, trainingLevel: batch.level, count: batch.count, preview: benchmark,
        publishAcceptedOnly: zeroTopicsOnly,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Question generation failed";
      console.log(JSON.stringify({ topicId: batch.topicId, targetLevel: batch.level, error: message.slice(0, 225) }));
      if (quotaError.test(message)) {
        console.log(JSON.stringify({ mode: "result", stopped: "quota" }));
        return;
      }
      continue;
    }
    const verified = zeroTopicsOnly ? await verifyPublishedBatch(batch.topicId, batch.chapter.id, result.acceptedIds) : undefined;
    console.log(JSON.stringify({ topicId: batch.topicId, targetLevel: batch.level, ...result, acceptedIds: undefined, verified }));
  }
  if (benchmark) return;
  const final = nextDate || verifyBank ? await inspectBank(auditLegacy) : null;
  console.log(JSON.stringify({ mode: "result", ...(final ?? { accepted: await countAccepted() }) }));
  if (!nextDate || !final) return;
  if (final.selectable < 180) {
    console.log(JSON.stringify({ assignedDate: nextDate, status: "insufficient_inventory", selectable: final.selectable }));
    return;
  }
  const paper = await assembleFullNeetExam({ assignedDate: nextDate });
  const published = paper.examId ? await getAdminDb().collection("exams").doc(paper.examId).get() : null;
  const blueprintVersion = published?.get("blueprintVersion");
  console.log(JSON.stringify({ ...paper, assignedDate: nextDate, blueprintVersion,
    trainingPaperReady: paper.status === "published" && blueprintVersion === TRAINING_BLUEPRINT_VERSION }));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Question bank expansion failed.");
  process.exitCode = 1;
});
