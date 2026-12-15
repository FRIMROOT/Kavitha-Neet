import { randomUUID } from "node:crypto";
import { NEET_SYLLABUS } from "@/config/syllabus";
import { isExamAIConfigured } from "@/lib/ai/clients/exam-client";
import { generateAndValidateQuestionBatch } from "@/lib/ai/exam/question-factory";
import { getAdminDb } from "@/lib/firebase/admin";
import { readQuestionInventory } from "@/lib/questions/question-inventory";
import { assembleFullNeetExam } from "@/lib/scheduling/exam-assembler";
import { prepareExamForDate } from "@/lib/scheduling/prepare-tomorrow-exam";
import { TRAINING_BLUEPRINT_VERSION, type TrainingInventoryGap } from "@/lib/scheduling/training-blueprint";
import type { ExamPaperMode } from "@/types/domain";

type PreparationState = {
  status: "preparing" | "ready" | "waiting_for_questions" | "failed";
  leaseId: string;
  nextCheckAt: number;
  runs: number;
  trainingGaps?: TrainingInventoryGap[];
  paperMode?: ExamPaperMode | null;
  checkedInputs?: string | null;
  revisionPaperId?: string | null;
};

type PreparationRun = { leaseId: string; runs: number; previous?: PreparationState };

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
    return { status: "preparing" as const, run: { leaseId, runs, previous: current } };
  });
}

export async function prepareMobileExam(date: string, run: PreparationRun, options = { allowGeneration: true }) {
  const db = getAdminDb();
  const ref = preparationRef(date);
  let status: PreparationState["status"] = "failed";
  let trainingGaps: TrainingInventoryGap[] = [];
  let paperMode: ExamPaperMode | null = null;
  let checkedInputs: string | null = null;
  let revisionPaperId: string | null = null;
  let freshInventoryChecks = 0;
  let reusedShortage = false;
  const readInputs = async () => {
    const [inventory, assembly] = await Promise.all([
      readQuestionInventory(db), db.collection("examAssemblyState").doc("papers").get(),
    ]);
    return {
      inventory,
      stamp: JSON.stringify([inventory.syllabusVersion, inventory.revision, assembly.data()?.revision ?? 0, TRAINING_BLUEPRINT_VERSION]),
    };
  };
  const prepareFromBank = async () => {
    freshInventoryChecks++;
    const result = await prepareExamForDate(date);
    if (result.status !== "invalid_paper" || !("repeatCount" in result) || result.repeatCount === 0 || result.examId.endsWith("_fresh")) {
      return result;
    }
    const replacement = await assembleFullNeetExam({ assignedDate: date, freshBooklet: true });
    return replacement.status === "published" ? prepareExamForDate(date) : replacement;
  };
  const fillGap = async (topicCounts: Record<string, number>) => {
    const gap = [...trainingGaps].sort((a, b) => (b.needed - b.available) - (a.needed - a.available))[0];
    if (!options.allowGeneration || !gap || !isExamAIConfigured()) return false;
    const topics = NEET_SYLLABUS.filter(({ subject }) => subject === gap.subject).flatMap((chapter) =>
      chapter.officialTopics.map((topic) => ({ chapter, topic, count: topicCounts[topic.id] ?? 0 })),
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

  const checkFreshPaper = async (stamp: string) => {
    const result = await prepareFromBank();
    trainingGaps = "trainingGaps" in result ? result.trainingGaps ?? [] : [];
    checkedInputs = result.status === "insufficient_inventory" && trainingGaps.length > 0 ? stamp : null;
    if (result.status === "ready") {
      status = "ready";
      paperMode = "fresh_benchmark";
    }
    return result.status === "ready";
  };

  try {
    const inputs = await readInputs();
    const previous = run.previous;
    if (previous?.status === "ready" && previous.paperMode === "revision" && previous.revisionPaperId &&
        previous.checkedInputs === inputs.stamp && previous.trainingGaps?.length) {
      const revision = await db.collection("exams").doc(previous.revisionPaperId).get();
      reusedShortage = revision.data()?.status === "published";
    }
    if (reusedShortage) {
      status = "ready";
      paperMode = "revision";
      trainingGaps = previous?.trainingGaps ?? [];
      checkedInputs = inputs.stamp;
      revisionPaperId = previous?.revisionPaperId ?? null;
    } else {
      if (await checkFreshPaper(inputs.stamp)) return;
      status = "waiting_for_questions";
      const revision = await assembleFullNeetExam({ assignedDate: date, revision: true });
      if (revision.status === "published") {
        status = "ready";
        paperMode = "revision";
        revisionPaperId = revision.examId;
      }
    }
    // Gap generation and independent validation continue even when the last shortage is still current.
    if (await fillGap(inputs.inventory.topicCounts)) await checkFreshPaper((await readInputs()).stamp);
  } catch (error) {
    console.error("Daily Exam preparation is deferred.", error instanceof Error ? error.message.split("https://")[0] : "Unknown error");
  } finally {
    await db.runTransaction(async (transaction) => {
      const current = (await transaction.get(ref)).data() as PreparationState | undefined;
      if (current?.leaseId !== run.leaseId) return;
      transaction.set(ref, { status, paperMode, trainingGaps, checkedInputs, revisionPaperId, freshInventoryChecks, reusedShortage,
        finishedAt: new Date().toISOString(), nextCheckAt: Date.now() + RETRY_MS }, { merge: true });
    });
  }
}
