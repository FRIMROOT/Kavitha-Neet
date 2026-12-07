import { randomUUID } from "node:crypto";
import { getChapterById } from "@/config/syllabus";
import { OFFICIAL_SYLLABUS } from "@/config/syllabus-2026";
import { getAdminDb } from "@/lib/firebase/admin";
import { generateAndValidateQuestionBatch } from "@/lib/ai/exam/question-factory";
import type { SubjectName, TrainingLevel } from "@/types/domain";

export type TopicInventory = { chapterId: string; topicId: string; count: number };
type Checkpoint = { leaseId?: string; nextEligibleAt?: number; lastAttemptAt?: number; attempts?: number };
const LEASE_MS = 10 * 60_000;
const RETRY_MS = 60 * 60_000;
const MAX_BATCHES = 2;
const LEVELS: readonly TrainingLevel[] = [3, 4, 5, 4, 2, 1];

export function planTopicExpansion(
  topics: readonly TopicInventory[],
  checkpoints: ReadonlyMap<string, Checkpoint>,
  now: number,
) {
  const chapters = new Map<string, number>();
  for (const topic of topics) chapters.set(topic.chapterId, (chapters.get(topic.chapterId) ?? 0) + topic.count);
  const stock = topics.reduce((total, { count }) => total + count, 0);
  const milestone = [2000, 5000, 50000].find((limit) => stock < limit);
  if (!milestone || !topics.length) return [];
  const target = topics.some((topic) => topic.count === 0) ? 1 : topics.some((topic) => topic.count < 4) ? 4 : Math.ceil(milestone / topics.length);
  return topics
    .filter((topic) => topic.count < target && (checkpoints.get(topic.topicId)?.nextEligibleAt ?? 0) <= now)
    .sort((a, b) =>
      Number(chapters.get(a.chapterId) !== 0) - Number(chapters.get(b.chapterId) !== 0) || a.count - b.count ||
      (checkpoints.get(a.topicId)?.lastAttemptAt ?? 0) - (checkpoints.get(b.topicId)?.lastAttemptAt ?? 0),
    )
    .map((topic) => ({ ...topic, requested: Math.min(4, target - topic.count) }));
}

export async function resumeTopicExpansion(inventory: readonly TopicInventory[], maxBatches = MAX_BATCHES) {
  const jobs = getAdminDb().collection("questionExpansionJobs");
  const snapshots = await jobs.where("syllabusVersion", "==", OFFICIAL_SYLLABUS.id).get();
  const checkpoints = new Map(snapshots.docs.map((doc) => [doc.get("topicId") as string, doc.data() as Checkpoint]));
  const planned = planTopicExpansion(inventory, checkpoints, Date.now());
  const tracks = new Set<SubjectName>();
  let accepted = 0;
  let attempted = 0;
  let deferred = 0;
  const db = getAdminDb();

  for (const topic of planned) {
    if (attempted >= Math.min(MAX_BATCHES, maxBatches)) break;
    const chapter = getChapterById(topic.chapterId);
    if (!chapter || tracks.has(chapter.subject)) continue;
    const ref = jobs.doc(OFFICIAL_SYLLABUS.id + "_" + topic.topicId);
    const leaseId = randomUUID();
    const started = Date.now();
    const attempt = await db.runTransaction(async (tx) => {
      const existing = (await tx.get(ref)).data() as Checkpoint | undefined;
      if ((existing?.nextEligibleAt ?? 0) > started) return null;
      const attempts = (existing?.attempts ?? 0) + 1;
      tx.set(ref, {
        syllabusVersion: OFFICIAL_SYLLABUS.id, topicId: topic.topicId, chapterId: topic.chapterId,
        leaseId, status: "running", attempts, lastAttemptAt: started, nextEligibleAt: started + LEASE_MS,
      }, { merge: true });
      return attempts;
    });
    if (attempt === null) continue;
    tracks.add(chapter.subject);
    attempted += 1;

    let saved = 0;
    let failure: string | null = null;
    let capacityExhausted = false;
    try {
      const result = await generateAndValidateQuestionBatch({
        engine: "exam", chapter, topicId: topic.topicId, count: topic.requested,
        trainingLevel: LEVELS[(attempt - 1) % LEVELS.length],
        interactive: true,
        publishAcceptedOnly: true,
        preferConceptual: true,
      });
      saved = result.accepted;
    } catch (error) {
      failure = error instanceof Error ? error.message.slice(0, 240) : "Question generation failed";
      capacityExhausted = /\b429\b|resource_exhausted|daily internal request budget|reserved remaining|capacity reached|provider cooldown/i.test(failure);
    }

    await db.runTransaction(async (tx) => {
      const current = (await tx.get(ref)).data() as Checkpoint | undefined;
      if (current?.leaseId !== leaseId) return;
      tx.set(ref, {
        status: saved ? "ready" : "deferred",
        lastAccepted: saved, lastError: failure,
        nextEligibleAt: saved ? 0 : Date.now() + RETRY_MS,
      }, { merge: true });
    });
    accepted += saved;
    if (!saved) deferred += 1;
    if (capacityExhausted) break;
  }
  return { accepted, attempted, deferred, pendingCandidates: planned.length };
}
