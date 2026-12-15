import { appendFile, readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import nextEnv from "@next/env";
import { getApp } from "firebase-admin/app";
import { APP_CONFIG } from "@/config/app-config";
import { getChapterById } from "@/config/syllabus";
import { OFFICIAL_SCOPE_NOTES, OFFICIAL_TOPICS } from "@/config/syllabus-2026";
import { callCoreExamAI } from "@/lib/ai/clients/exam-client";
import { getAdminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { QuestionExposure, readQuestionExposure, unusedQuestions } from "@/lib/questions/question-exposure";
import { recordQuestionInventoryChanges } from "@/lib/questions/question-inventory";
import { addDaysToDateKey, getISTParts } from "@/lib/scheduling/ist-clock";
import { prepareExamForDate } from "@/lib/scheduling/prepare-tomorrow-exam";
import { selectTrainingQuestions, TRAINING_QUOTAS } from "@/lib/scheduling/training-blueprint";
import { toLegacyDifficulty } from "@/lib/scoring/difficulty-calibration";
import { assessAuthoredVerdict, DraftSchema, makeCandidate, readCandidates, reviewAuthoredCandidates, REVIEW_VERSION, type Candidate } from "@/lib/ai/exam/authored-drafts";
import type { ExamRecord, ProtectedAnswerKey, SanitizedQuestion, SubjectName } from "@/types/domain";

async function main() {
  nextEnv.loadEnvConfig(process.cwd());
  const args = process.argv.slice(2);
  const value = (name: string) => args.find((arg) => arg.startsWith(name + "="))?.slice(name.length + 1);
  const file = value("--file");
  const log = value("--log");
  const draftBatches = Number(value("--draft-batches") ?? 0);
  const prepareDate = value("--prepare-date");
  const maxPublish = Number(value("--max-publish") ?? 180);
  if ((!file && !draftBatches) || !log) throw new Error("Supply --file=<authored input> or --draft-batches=<count>, and --log=<private audit file>.");
  if (!Number.isInteger(draftBatches) || draftBatches < 0 || draftBatches > 34) throw new Error("Draft batch limit must be 0–34.");
  if (!Number.isInteger(maxPublish) || maxPublish < 1 || maxPublish > 180) throw new Error("Publication limit must be 1–180.");
  const track = value("--track");
  const size = Number(value("--batch-size") ?? 8);
  if (!Number.isInteger(size) || size < 1 || size > 12) throw new Error("Batch size must be 1–12.");
  const apply = args.includes("--apply");
  const fillEmptyTopics = args.includes("--fill-empty-topics");
  if (fillEmptyTopics && (!file || draftBatches)) throw new Error("Empty-topic coverage uses an authored review file only.");
  const today = getISTParts().dateKey;
  if (prepareDate && (!apply || track || ![addDaysToDateKey(today, 1), addDaysToDateKey(today, 2)].includes(prepareDate))) {
    throw new Error("--prepare-date requires an all-subject apply run one or two days ahead in IST.");
  }
  if (!isFirebaseAdminConfigured()) throw new Error("Firebase Admin is not configured.");
  const db = getAdminDb();
  const project = getApp().options.projectId ?? process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!project || project !== value("--project")) throw new Error("Firebase project does not match --project.");
  if (prepareDate) {
    const existing = await db.collection("exams").where("assignedDate", "==", prepareDate)
      .where("status", "==", "published").where("isReserve", "==", false).limit(1).get();
    if (!existing.empty) {
      const result = await prepareExamForDate(prepareDate);
      console.log(JSON.stringify({ mode: "paper", ...result }));
      if (result.status !== "ready") process.exitCode = 2;
      return;
    }
  }

  const exposure = new QuestionExposure();
  const [bank, papers, quizzes, attempts] = await Promise.all([
    db.collection("questions").get(),
    db.collection("exams").where("status", "==", "published").select("questions").get(),
    db.collection("quizAttempts").select("questionIds", "questionHistory").get(),
    db.collection("examAttempts").select("examId", "status", "startedAt", "assignedQuestionIds").get(),
  ]);
  const inventory = bank.docs.map((doc) => doc.data() as SanitizedQuestion);
  const coveredTopics = new Set(inventory.filter((q) => q.validationStatus === "auto_accepted" && q.topicId).map((q) => q.topicId));
  for (const question of inventory) exposure.add(question);
  const allocated = await readQuestionExposure(db, quizzes.docs.map((doc) => doc.data()), attempts.docs.map((doc) => doc.data()));
  for (const doc of papers.docs) {
    for (const question of (doc.data() as ExamRecord).questions) allocated.add(question);
  }
  const unused = unusedQuestions(inventory.filter((q) => q.validationStatus === "auto_accepted" && q.estimatedTrainingLevel), allocated);
  const keyed: SanitizedQuestion[] = [];
  for (let i = 0; i < unused.length; i += 50) {
    const slice = unused.slice(i, i + 50);
    const keys = await db.getAll(...slice.map((item) => db.collection("questionAnswerKeys").doc(item.id)));
    const byId = new Map(keys.map((doc) => [doc.id, doc.data() as ProtectedAnswerKey | undefined]));
    for (const q of slice) {
      const key = byId.get(q.id);
      if (key?.questionId === q.id && key.questionVersion === q.version && key.explanation?.trim() &&
          [1, 2, 3, 4].includes(key.correctOption)) keyed.push(q);
    }
  }
  const gaps = new Map(Object.keys(TRAINING_QUOTAS).flatMap((subject) =>
    selectTrainingQuestions(keyed, subject as SubjectName, new Set()).gaps,
  ).map((gap) => [gap.subject + ":" + gap.level, gap.needed - gap.available]));
  const audited = await readFile(log, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
  const reviewedIds = new Set(audited.trim().split(/\r?\n/).filter(Boolean).map((line) => (JSON.parse(line) as { id: string }).id));
  const staged = (file ? readCandidates(await readFile(file, "utf8"), new Date().toISOString()) : [])
    .filter(({ question }) => !fillEmptyTopics || !coveredTopics.has(question.topicId))
    .filter(({ question }) => !track || question.subject === track);
  const freshCandidates = (items: Candidate[]) => items.filter(({ question }) => {
    if (reviewedIds.has(question.id) || exposure.has(question, true)) return false;
    exposure.add(question);
    return true;
  });
  const candidates = freshCandidates(staged);
  console.log(JSON.stringify({ mode: apply ? "apply" : "preview", project, track: track ?? "all",
    authored: staged.length, queued: candidates.length, draftBatches, callsPlanned: Math.ceil(candidates.length / size) + draftBatches * 2,
    gaps: Object.fromEntries(gaps) }));
  if (!apply) return;
  const shortages = () => [...gaps.entries()].filter(([key, count]) => count > 0 && (!track || key.startsWith(track + ":")));
  const initialShortage = shortages().reduce((sum, [, count]) => sum + count, 0);
  if (draftBatches && initialShortage > maxPublish) {
    throw new Error(`The live blueprint has ${initialShortage} unfilled slots, above this run's ${maxPublish}-question authorization.`);
  }
  let publishedCount = 0;
  const reviewAndPublish = async (slice: Candidate[], label: string) => {
    const result = await reviewAuthoredCandidates(slice);
    const verdicts = new Map(result.data.results.map((review) => [review.questionId, review]));
    const logRows = [];
    const batch = db.batch();
    const acceptedByBucket = new Map<string, number>();
    const acceptedTopics = new Set<string>();
    let accepted = 0;
    for (const candidate of slice) {
      const { question, key, intendedLevel } = candidate;
      const verdict = verdicts.get(question.id);
      const { evidence, level, consistent, validated } = assessAuthoredVerdict(candidate, verdict);
      const bucket = question.subject + ":" + level;
      const batched = acceptedByBucket.get(bucket) ?? 0;
      const remaining = (gaps.get(bucket) ?? 0) - batched;
      const fillsEmptyTopic = fillEmptyTopics && question.topicId && !coveredTopics.has(question.topicId) && !acceptedTopics.has(question.topicId);
      const passed = validated && (!fillEmptyTopics ? remaining > 0 : Boolean(fillsEmptyTopic)) && publishedCount + accepted < maxPublish;
      logRows.push({
        id: question.id, track: question.subject, topicId: question.topicId, intendedLevel, level: level ?? null,
        passed, validated, keyAgreed: verdict?.derivedOption === key, consistent: Boolean(consistent), issues: verdict?.issues ?? [],
        evidence: evidence ?? null, stem: question.stem,
      });
      if (!passed || !verdict || !level) continue;
      acceptedByBucket.set(bucket, batched + 1);
      if (question.topicId) acceptedTopics.add(question.topicId);
      const keyDoc: ProtectedAnswerKey = {
        questionId: question.id, questionVersion: question.version, correctOption: verdict.derivedOption,
        explanation: verdict.reasoningSummary, optionExplanations: verdict.optionExplanations, validatorModel: result.model,
        validatorVersion: REVIEW_VERSION, validatedAt: new Date().toISOString(), deterministicCheckPassed: true,
      };
      const published = {
        ...question, estimatedTrainingLevel: level, difficulty: toLegacyDifficulty(level),
      };
      batch.create(db.collection("questions").doc(question.id), published);
      recordQuestionInventoryChanges(db, batch, [[undefined, published]]);
      batch.create(db.collection("questionAnswerKeys").doc(question.id), keyDoc);
      batch.create(db.collection("questionValidationRuns").doc(question.id + "_v1"), {
        questionId: question.id, passed: true, generatorOption: key, validatorOption: verdict.derivedOption,
        difficultyEvidence: evidence, calibratedLevel: level, validatorModel: result.model, validatorVersion: REVIEW_VERSION,
        confidence: verdict.confidence, validatedAt: keyDoc.validatedAt,
      });
      accepted++;
    }
    if (accepted > 0) {
      await batch.commit();
      publishedCount += accepted;
      for (const [bucket, count] of acceptedByBucket) gaps.set(bucket, (gaps.get(bucket) ?? 0) - count);
      for (const topicId of acceptedTopics) coveredTopics.add(topicId);
    }
    await appendFile(log, logRows.map((row) => JSON.stringify(row)).join("\n") + "\n");
    console.log(JSON.stringify({ track: track ?? "all", label, reviewed: slice.length, accepted, requests: result.requests,
      input: result.inputTokens, output: result.outputTokens, thinking: result.thinkingTokens, gaps: Object.fromEntries(shortages()) }));
  };
  for (let i = 0; i < candidates.length && publishedCount < maxPublish && (fillEmptyTopics || shortages().length); i += size) {
    if (i) await delay(6500);
    await reviewAndPublish(candidates.slice(i, i + size), `authored-${i / size + 1}`);
  }

  let requestErrors = 0;
  for (let i = 0; i < draftBatches && shortages().length; i++) {
    if (i || candidates.length) await delay(6500);
    const levelsByTrack = new Map<string, { level: number; remaining: number }[]>();
    for (const [bucket, remaining] of shortages()) {
      const [subject, level] = bucket.split(":");
      const deficits = levelsByTrack.get(subject) ?? [];
      deficits.push({ level: Number(level), remaining });
      levelsByTrack.set(subject, deficits);
    }
    const [subject, levels] = [...levelsByTrack].sort(([, first], [, second]) =>
      second.reduce((sum, x) => sum + x.remaining, 0) - first.reduce((sum, x) => sum + x.remaining, 0))[0];
    const allTopics = OFFICIAL_TOPICS.filter((topic) => getChapterById(topic.chapterId)?.subject === subject);
    const offset = i * 7 % allTopics.length;
    const allowedTopics = [...allTopics.slice(offset), ...allTopics.slice(0, offset)].slice(0, 16);
    const allowedTopicIds = new Set(allowedTopics.map((topic) => topic.id));
    try {
      const draft = await callCoreExamAI({
        model: APP_CONFIG.ai.models.examGeneration,
        taskName: "fresh_mock_gap_draft", promptVersion: "fresh_mock_gap_v1", priority: "normal",
        temperature: 0.65, timeoutMs: 70_000, maxRetries: 0,
        systemInstruction: "Write original single-correct NEET UG practice MCQs from the provided official topics. Avoid copied past papers, unsafe instructions, and close variants. Derive the correct option before drafting distractors.",
        prompt: [
          `Draft ${size} original ${subject} questions in approximately these proportions, covering every listed level when possible: ${JSON.stringify(levels)}. Vary topics and question structure.`,
          "L1 is direct recall or substitution. L2 takes two linked inferences within ONE scientific principle without data analysis. L3 links two concepts or draws a scientific inference from data in two substantive steps. L4 requires three steps involving at least two concepts. L5 requires at least four linked steps across at least three concepts, plus data inference or multiple distinct scientific calculations. Arithmetic alone does not add a step.",
          "Return the exact topic ID, intended level, self-contained stem, correct option text and three plausible distinct distractors. Keep the options concise. Use no external figures.",
          JSON.stringify(allowedTopics.map((topic) => ({ topicId: topic.id, name: topic.name,
            scope: topic.subtopics.map(({ name }) => name), exclusions: OFFICIAL_SCOPE_NOTES[topic.unitId] }))),
        ].join("\n\n"),
        schema: DraftSchema,
      });
      const fresh = freshCandidates(draft.data.questions.slice(0, size)
        .filter((item) => allowedTopicIds.has(item.topicId))
        .map((item) => makeCandidate(item, new Date().toISOString(), true))
        .filter((item): item is Candidate => item !== null));
      if (fresh.length) {
        await delay(6500);
        await reviewAndPublish(fresh, `draft-${i + 1}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Draft or review failed.";
      if (/(quota|429|budget|cooldown|capacity|resource.exhausted)/i.test(message)) throw error;
      console.log(JSON.stringify({ label: `draft-${i + 1}`, subject, batchError: message.slice(0, 160) }));
      if (++requestErrors >= 4) throw new Error("Four draft or review requests failed. Inspect the batch log before retrying.");
    }
  }
  const remaining = shortages().reduce((sum, [, count]) => sum + count, 0);
  console.log(JSON.stringify({ mode: "result", remaining, gaps: Object.fromEntries(shortages()) }));
  if (remaining && (draftBatches || prepareDate)) {
    process.exitCode = 2;
  } else if (prepareDate) {
    const result = await prepareExamForDate(prepareDate);
    console.log(JSON.stringify({ mode: "paper", ...result }));
    if (result.status !== "ready") process.exitCode = 2;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Independent validation failed.");
  process.exitCode = 1;
});
