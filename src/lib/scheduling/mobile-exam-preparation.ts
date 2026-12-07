import { randomUUID } from "node:crypto";
import { NEET_SYLLABUS } from "@/config/syllabus";
import { isExamAIConfigured } from "@/lib/ai/clients/exam-client";
import { generateAndValidateQuestionBatch } from "@/lib/ai/exam/question-factory";
import { getAdminDb } from "@/lib/firebase/admin";
import { assembleFullNeetExam } from "@/lib/scheduling/exam-assembler";
import { prepareExamForDate } from "@/lib/scheduling/prepare-tomorrow-exam";
import type { TrainingInventoryGap } from "@/lib/scheduling/training-blueprint";
import type { ExamPaperMode } from "@/types/domain";

type PreparationState = {
  status: "preparing" | "ready" | "waiting_for_questions" | "failed";
  leaseId: string;
  nextCheckAt: number;
  runs: number;
  trainingGaps?: TrainingInventoryGap[];
  paperMode?: ExamPaperMode | null;
};

// Coalesce requests from multiple phones and cool down after a shortage or interrupted run.
const LEASE_MS = 4 * 60_000;
const RETRY_MS = 30 * 60_000;

function preparationRef(date: string) {
  return getAdminDb().collection("automationRuns").doc(`mobile_exam_preparation_${date}`);
}

export async function readMobileExamPreparation(date: string) {
  const data = (await preparationRef(date).get()).data() as PreparationState | undefined;
  if (!data) return null;
  return {
    status: data.status === "preparing" && data.nextCheckAt <= Date.now() ? "failed" : data.status,
    trainingGaps: data.trainingGaps ?? [],
    paperMode: data.paperMode ?? null,
  };
}

export async function reserveMobileExamPreparation(date: string) {
  const db = getAdminDb();
  const ref = preparationRef(date);
  const leaseId = randomUUID();
  const now = Date.now();
  return db.runTransaction(async (transaction) => {
    const current = (await transaction.get(ref)).data() as PreparationState | undefined;
    if (current && current.nextCheckAt > now) return { status: current.status, run: null };
    const runs = (current?.runs ?? 0) + 1;
    transaction.set(ref, {
      id: ref.id, jobType: "mobile_exam_preparation", assignedDate: date,
      status: "preparing", leaseId, runs, nextCheckAt: now + LEASE_MS, startedAt: new Date(now).toISOString(),
    }, { merge: true });
    return { status: "preparing" as const, run: { leaseId, runs } };
  });
}

export async function prepareMobileExam(date: string, run: { leaseId: string; runs: number }, options = { allowGeneration: true }) {
  const db = getAdminDb();
  const ref = preparationRef(date);
  let status: PreparationState["status"] = "failed";
  let trainingGaps: TrainingInventoryGap[] = [];
  let paperMode: ExamPaperMode | null = null;
  const prepareFromBank = async () => {
    const result = await prepareExamForDate(date);
    if (result.status !== "invalid_paper" || !("repeatCount" in result) || result.repeatCount === 0 || result.examId.endsWith("_fresh")) {
      return result;
    }
    const replacement = await assembleFullNeetExam({ assignedDate: date, freshBooklet: true });
    return replacement.status === "published" ? prepareExamForDate(date) : replacement;
  };
  const fillGap = async () => {
    const gap = [...trainingGaps].sort((a, b) => (b.needed - b.available) - (a.needed - a.available))[0];
    if (!options.allowGeneration || !gap || !isExamAIConfigured()) return false;
    const eligible = await db.collection("questions").where("subject", "==", gap.subject)
      .where("validationStatus", "==", "auto_accepted").select("topicId").get();
    const counts = new Map<string, number>();
    for (const doc of eligible.docs) {
      const topicId = doc.data().topicId as string | undefined;
      if (topicId) counts.set(topicId, (counts.get(topicId) ?? 0) + 1);
    }
    const topics = NEET_SYLLABUS.filter(({ subject }) => subject === gap.subject).flatMap((chapter) =>
      chapter.officialTopics.map((topic) => ({ chapter, topic, count: counts.get(topic.id) ?? 0 })),
    ).sort((a, b) => a.count - b.count);
    const minimum = topics.filter(({ count }) => count === topics[0]?.count);
    const next = minimum[(run.runs - 1) % minimum.length];
    if (!next) return false;
    const { chapter, topic } = next;
    const generated = await generateAndValidateQuestionBatch({
      engine: "exam", chapter, topicId: topic.id, trainingLevel: gap.level, count: Math.min(6, gap.needed - gap.available),
      interactive: true, publishAcceptedOnly: true,
      preferConceptual: true,
    });
    return generated.accepted > 0;
  };

  try {
    let result = await prepareFromBank();
    if (result.status !== "ready") {
      trainingGaps = "trainingGaps" in result ? result.trainingGaps ?? [] : [];
      status = "waiting_for_questions";
      // Reserve a complete revision paper even when generation is unavailable.
      const revision = await assembleFullNeetExam({ assignedDate: date, revision: true });
      if (revision.status === "published") {
        status = "ready";
        paperMode = "revision";
      }
      if (await fillGap()) result = await prepareFromBank();
    }
    if (result.status === "ready") {
      status = "ready";
      paperMode = "fresh_benchmark";
      trainingGaps = [];
    } else if ("trainingGaps" in result) trainingGaps = result.trainingGaps ?? [];
  } catch (error) {
    console.error("Daily Exam preparation is deferred.", error instanceof Error ? error.message.split("https://")[0] : "Unknown error");
  } finally {
    await db.runTransaction(async (transaction) => {
      const current = (await transaction.get(ref)).data() as PreparationState | undefined;
      if (current?.leaseId !== run.leaseId) return;
      transaction.set(ref, { status, paperMode, trainingGaps, finishedAt: new Date().toISOString(), nextCheckAt: Date.now() + RETRY_MS }, { merge: true });
    });
  }
}
