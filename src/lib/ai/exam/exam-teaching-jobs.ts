import { randomUUID } from "node:crypto";
import { getAdminDb } from "@/lib/firebase/admin";
import type { ExamAttemptRecord, ExamRecord, ProtectedAnswerKey, TeachingLanguage } from "@/types/domain";
import { buildExplanationCacheKey, generateWrongAnswerTeachings } from "./wrong-answer-teacher";

const LEASE_MS = 3 * 60_000;

export async function processExamTeaching(attempt: ExamAttemptRecord) {
  if (attempt.status !== "completed") throw new Error("Exam must be scored before teaching.");
  const db = getAdminDb();
  const job = db.collection("examTeachingJobs").doc(attempt.id);
  const attemptRef = db.collection("examAttempts").doc(attempt.id);
  const leaseId = randomUUID();
  const now = Date.now();
  const failures = await db.runTransaction(async (tx) => {
    const current = (await tx.get(job)).data();
    if (current?.status === "completed" || (current?.nextAttemptAt ?? 0) > now) return null;
    tx.set(job, {
      attemptId: attempt.id, studentId: attempt.studentId, status: "running", leaseId, nextAttemptAt: now + LEASE_MS,
    }, { merge: true });
    return Number(current?.failures ?? 0);
  });
  if (failures === null) return { generated: 0, remaining: null, teachingStatus: attempt.teachingStatus ?? "partial" };

  let remaining: number | null = null;
  let generated = 0;
  let failed = true;
  try {
    const [paper, keysDoc, settings] = await Promise.all([
      db.collection("exams").doc(attempt.examId).get(), db.collection("examAnswerKeys").doc(attempt.examId).get(),
      db.collection("userSettings").doc(attempt.studentId).get(),
    ]);
    const questions = (paper.data() as ExamRecord | undefined)?.questions;
    const keys = keysDoc.get("keys") as Record<string, ProtectedAnswerKey> | undefined;
    if (!questions || !keys) throw new Error("Exam teaching source unavailable.");
    const language = (settings.get("teachingLanguage") ?? "en") as TeachingLanguage;
    const responseMap = new Map(attempt.responses.map((response) => [response.questionNumber, response]));
    const items = questions.flatMap((question) => {
      const response = responseMap.get(question.questionNumber);
      const selectedOption = response?.status === "answered" ? response.selectedOptions[0] ?? null : null;
      const answerKey = keys[question.id];
      if (!answerKey || selectedOption === answerKey.correctOption) return [];
      return [{ question, answerKey, selectedOption }];
    });
    const cache = db.collection("aiExplanations");
    const refs = items.map(({ question, selectedOption }) => cache.doc(buildExplanationCacheKey(question.id, question.version, selectedOption, language)));
    const missing: typeof items = [];
    for (let i = 0; i < refs.length; i += 40) {
      const snapshots = await db.getAll(...refs.slice(i, i + 40));
      snapshots.forEach((snapshot, j) => { if (!snapshot.exists) missing.push(items[i + j]); });
    }
    remaining = missing.length;
    if (remaining) {
      const result = await generateWrongAnswerTeachings({ engine: "exam", language, items: missing.slice(0, 8), bounded: true });
      generated = new Set(result.map(({ questionId }) => questionId)).size;
      remaining = Math.max(0, remaining - generated);
    }
    failed = remaining > 0 && generated === 0;
  } catch {
    // The scored result and deterministic explanations remain available during recovery.
  }

  const complete = remaining === 0;
  const nextFailures = failed ? failures + 1 : 0;
  const teachingStatus = complete ? "completed" : "partial";
  await db.runTransaction(async (tx) => {
    if ((await tx.get(job)).get("leaseId") !== leaseId) return;
    tx.set(job, {
      status: complete ? "completed" : "pending", remaining, failures: nextFailures,
      nextAttemptAt: complete ? null : Date.now() + (failed ? Math.min(360, 5 * 2 ** Math.min(nextFailures, 7)) * 60_000 : 0),
      updatedAt: new Date().toISOString(),
    }, { merge: true });
    tx.update(attemptRef, { teachingStatus });
  });
  return { generated, remaining, teachingStatus };
}

export async function resumeQueuedExamTeaching() {
  const db = getAdminDb();
  const jobs = await db.collection("examTeachingJobs").where("nextAttemptAt", "<=", Date.now())
    .where("nextAttemptAt", ">", 0).orderBy("nextAttemptAt").limit(1).get();
  const job = jobs.docs[0];
  if (!job) return null;
  const attempt = (await db.collection("examAttempts").doc(job.id).get()).data() as ExamAttemptRecord | undefined;
  if (!attempt || attempt.status !== "completed") {
    await job.ref.set({ status: "blocked", nextAttemptAt: null }, { merge: true });
    return null;
  }
  return processExamTeaching(attempt);
}
