import { randomUUID } from "node:crypto";
import { getAdminDb } from "@/lib/firebase/admin";
import { QuestionExposure } from "@/lib/questions/question-exposure";
import { recordQuestionInventoryChanges } from "@/lib/questions/question-inventory";
import { toLegacyDifficulty } from "@/lib/scoring/difficulty-calibration";
import type { ProtectedAnswerKey, SanitizedQuestion } from "@/types/domain";
import { assessAuthoredVerdict, reviewAuthoredCandidates, REVIEW_VERSION, type Candidate } from "./authored-drafts";

const QUEUE = "examDraftReviewQueue";
const LOCK_MS = 4 * 60_000;
const NORMAL_RETRY_MS = 30 * 60_000;
const MAX_INCOMPLETE_RESPONSES = 3;

export async function resumeAuthoredReviewQueue() {
  const db = getAdminDb();
  const queue = db.collection(QUEUE);
  const now = Date.now();
  const token = randomUUID();

  const due = await db.runTransaction(async (tx) => {
    const batch = await tx.get(queue.where("eligibleAt", ">", 0).where("eligibleAt", "<=", now).orderBy("eligibleAt").limit(8));
    for (const doc of batch.docs) tx.update(doc.ref, { status: "reviewing", leaseId: token, eligibleAt: now + LOCK_MS });
    return batch.docs;
  });
  if (!due.length) return null;
  const items = due.map((doc) => doc.get("candidate") as Candidate);
  const nextAttempt = Date.now() + NORMAL_RETRY_MS;

  try {
    const result = await reviewAuthoredCandidates(items);
    const verdicts = new Map(result.data.results.map((verdict) => [verdict.questionId, verdict]));
    return await db.runTransaction(async (tx) => {
      const liveQueue = await tx.getAll(...due.map((doc) => doc.ref));
      if (liveQueue.some((doc) => doc.get("leaseId") !== token)) return { submitted: due.length, accepted: 0, leaseExpired: true };
      const chapters = [...new Set(items.map(({ question }) => question.chapterId))];
      const [snapshots, existing] = await Promise.all([
        Promise.all(chapters.map((id) => tx.get(db.collection("questions").where("chapterId", "==", id).select("chapterId", "stem", "fingerprint")))),
        tx.getAll(...items.map(({ question }) => db.collection("questions").doc(question.id))),
      ]);
      const exposure = new QuestionExposure();
      for (const snap of snapshots) for (const doc of snap.docs) {
        const data = doc.data();
        if (typeof data.stem === "string") exposure.add({ ...data, id: doc.id } as SanitizedQuestion);
        else exposure.addId(doc.id);
      }
      const evaluatedAt = new Date().toISOString();
      let accepted = 0;
      let rejected = 0;
      let duplicates = 0;
      let retried = 0;
      const published: SanitizedQuestion[] = [];
      for (const [index, candidate] of items.entries()) {
        const { question, key } = candidate;
        const ref = due[index].ref;
        const verdict = verdicts.get(question.id);
        const attempts = Number(liveQueue[index].get("attempts") ?? 0) + 1;
        if (!verdict) {
          const exhausted = attempts >= MAX_INCOMPLETE_RESPONSES;
          tx.update(ref, { status: exhausted ? "review_error" : "pending", attempts, eligibleAt: exhausted ? 0 : nextAttempt, evaluatedAt });
          retried++;
          continue;
        }
        const { validated, level, evidence } = assessAuthoredVerdict(candidate, verdict);
        if (!validated || !level) {
          tx.update(ref, { status: "rejected", eligibleAt: 0, attempts, evaluatedAt, issues: verdict.issues ?? [], keyAgreed: verdict.derivedOption === key });
          rejected++;
          continue;
        }
        if (existing[index].exists || exposure.has(question, true)) {
          tx.update(ref, { status: "duplicate", eligibleAt: 0, attempts, evaluatedAt });
          duplicates++;
          continue;
        }
        const protectedKey: ProtectedAnswerKey = {
          questionId: question.id, questionVersion: question.version, correctOption: key,
          explanation: verdict.reasoningSummary, optionExplanations: verdict.optionExplanations,
          validatorModel: result.model, validatorVersion: REVIEW_VERSION, validatedAt: evaluatedAt, deterministicCheckPassed: true,
        };
        tx.create(existing[index].ref, { ...question, difficulty: toLegacyDifficulty(level), estimatedTrainingLevel: level, updatedAt: evaluatedAt });
        tx.create(db.collection("questionAnswerKeys").doc(question.id), protectedKey);
        tx.create(db.collection("questionValidationRuns").doc(question.id + "_v1"), {
          questionId: question.id, passed: true, generatorOption: key, validatorOption: verdict.derivedOption, calibratedLevel: level,
          difficultyEvidence: evidence, validatorModel: result.model, validatorVersion: REVIEW_VERSION, confidence: verdict.confidence, validatedAt: evaluatedAt,
        });
        tx.update(ref, { status: "accepted", eligibleAt: 0, attempts, evaluatedAt });
        exposure.add(question);
        published.push({ ...question, estimatedTrainingLevel: level });
        accepted++;
      }
      recordQuestionInventoryChanges(db, tx, published.map((question) => [undefined, question]));
      return { submitted: due.length, accepted, rejected, duplicates, retried, requests: result.requests,
        inputTokens: result.inputTokens, outputTokens: result.outputTokens, thinkingTokens: result.thinkingTokens };
    });
  } catch (error) {
    const capacity = /\b429\b|resource_exhausted|budget|reserved remaining|capacity|cooldown/i.test(error instanceof Error ? error.message : "");
    await db.runTransaction(async (tx) => {
      const current = await tx.getAll(...due.map((doc) => doc.ref));
      for (const doc of current) if (doc.get("leaseId") === token) {
        tx.update(doc.ref, { status: "pending", eligibleAt: nextAttempt, deferredReason: capacity ? "capacity" : "validation_service" });
      }
    });
    return { submitted: due.length, accepted: 0, deferred: capacity ? "capacity" : "validation_service" };
  }
}
