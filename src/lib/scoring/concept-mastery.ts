import type { Firestore, Transaction } from "firebase-admin/firestore";
import { OFFICIAL_TOPICS } from "@/config/syllabus-2026";
import type { SanitizedQuestion, TrainingLevel } from "@/types/domain";

const chaptersByTopic = new Map(OFFICIAL_TOPICS.map((topic) => [topic.id, topic.chapterId]));

export type ConceptMasteryLevel = { topicId: string; level: TrainingLevel; attempted: number; correct: number };

export async function stageNewConceptEvidence(
  db: Firestore, tx: Transaction, studentId: string, now: string,
  observations: Array<{ question: SanitizedQuestion; correct: boolean }>,
) {
  const candidates = observations.flatMap(({ question, correct }) => {
    const { topicId, estimatedTrainingLevel: level, chapterId, fingerprint } = question;
    if (!topicId || !level || !fingerprint || chaptersByTopic.get(topicId) !== chapterId) return [];
    return [{
      topicId, level, chapterId, correct,
      ref: db.collection("conceptEvidence").doc(studentId + "_" + fingerprint),
    }];
  });
  const unique = [...new Map(candidates.map((candidate) => [candidate.ref.id, candidate])).values()];
  if (!unique.length) return;
  const priorEvidence = await tx.getAll(...unique.map(({ ref }) => ref));
  const newEvidence = unique.filter((_, index) => !priorEvidence[index].exists);
  const pending = new Map<string, ConceptMasteryLevel & { chapterId: string }>();
  for (const evidence of newEvidence) {
    const { topicId, level, chapterId, correct } = evidence;
    const id = studentId + "_" + topicId + "_L" + level;
    const record = pending.get(id) ?? { topicId, level, chapterId, attempted: 0, correct: 0 };
    record.attempted += 1;
    record.correct += Number(correct);
    pending.set(id, record);
  }
  const mastery = [...pending].map(([id, record]) => ({
    ref: db.collection("conceptMastery").doc(id), record,
  }));
  if (!mastery.length) return;
  const previous = await tx.getAll(...mastery.map(({ ref }) => ref));
  for (const { ref, topicId, level, correct } of newEvidence) {
    tx.set(ref, { studentId, topicId, level, correct, recordedAt: now });
  }
  mastery.forEach(({ ref, record }, index) => {
    const prior = previous[index].data() as ConceptMasteryLevel | undefined;
    tx.set(ref, {
      ...record, studentId,
      attempted: record.attempted + (prior?.attempted ?? 0),
      correct: record.correct + (prior?.correct ?? 0),
      updatedAt: now,
    }, { merge: true });
  });
}
