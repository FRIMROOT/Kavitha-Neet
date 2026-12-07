import { OFFICIAL_TOPICS } from "@/config/syllabus-2026";
import { findScopeExclusion } from "@/config/syllabus-2026/scope";
import type { ExamRecord, SanitizedQuestion, SubjectName, TrainingLevel } from "@/types/domain";

export const TRAINING_BLUEPRINT_VERSION = "NEET_180_TRAINING_v2";

export function getExamPaperMode(paper: Pick<ExamRecord, "id" | "paperMode" | "blueprintVersion" | "supersedesExamId">) {
  return paper.paperMode ?? (paper.blueprintVersion === TRAINING_BLUEPRINT_VERSION && paper.supersedesExamId &&
    paper.id.endsWith("_fresh") ? "fresh_benchmark" : null);
}

export const TRAINING_QUOTAS: Record<SubjectName, Record<TrainingLevel, number>> = {
  Physics: { 1: 5, 2: 7, 3: 18, 4: 11, 5: 4 },
  Chemistry: { 1: 5, 2: 7, 3: 18, 4: 11, 5: 4 },
  Botany: { 1: 4, 2: 7, 3: 18, 4: 11, 5: 5 },
  Zoology: { 1: 4, 2: 6, 3: 18, 4: 12, 5: 5 },
};

export const TRAINING_LEVELS: readonly TrainingLevel[] = [1, 2, 3, 4, 5];

export interface TrainingInventoryGap {
  subject: SubjectName;
  level: TrainingLevel;
  needed: number;
  available: number;
}

const topicsById = new Map(OFFICIAL_TOPICS.map((topic) => [topic.id, topic]));

export function selectTrainingQuestions(
  pool: SanitizedQuestion[], subject: SubjectName, recentIds: ReadonlySet<string>,
  recentFamilies: ReadonlyMap<string, number> = new Map(),
  priorAssignments: ReadonlySet<string> = new Set(),
  familyLimit = 2,
) {
  const groups = new Map<TrainingLevel, SanitizedQuestion[]>(TRAINING_LEVELS.map((level) => [level, []]));
  for (const question of pool) {
    const topic = question.topicId ? topicsById.get(question.topicId) : undefined;
    if (question.subject === subject && question.validationStatus === "auto_accepted" && question.estimatedTrainingLevel &&
        topic && topic.chapterId === question.chapterId &&
        !findScopeExclusion([topic.unitId], [question.stem, question.topic, question.assertionText, question.reasonText].filter(Boolean).join(" "))) {
      groups.get(question.estimatedTrainingLevel)?.push(question);
    }
  }

  const selected: SanitizedQuestion[] = [];
  const gaps: TrainingInventoryGap[] = [];
  const chapterCounts = new Map<string, number>();
  const topicCounts = new Map<string, number>();
  const patternCounts = new Map<string, number>();
  const templateCounts = new Map<string, number>();
  const seen = new Set<string>();

  // Fill the most constrained levels first so a duplicated fingerprint cannot displace a scarce item.
  const levels = [...TRAINING_LEVELS].sort((a, b) => {
    const margin = (level: TrainingLevel) => (groups.get(level)?.length ?? 0) - TRAINING_QUOTAS[subject][level];
    return margin(a) - margin(b);
  });

  for (const level of levels) {
    const quota = TRAINING_QUOTAS[subject][level];
    const candidates = groups.get(level) ?? [];
    let available = 0;
    while (available < quota && candidates.length > 0) {
      candidates.sort((a, b) =>
        Number(recentIds.has(a.id)) - Number(recentIds.has(b.id)) ||
        Number(priorAssignments.has(a.id)) - Number(priorAssignments.has(b.id)) ||
        (chapterCounts.get(a.chapterId) ?? 0) - (chapterCounts.get(b.chapterId) ?? 0) ||
        (topicCounts.get(a.topicId ?? "") ?? 0) - (topicCounts.get(b.topicId ?? "") ?? 0) ||
        (templateCounts.get(a.templateFamily ?? "") ?? 0) - (templateCounts.get(b.templateFamily ?? "") ?? 0) ||
        (recentFamilies.get(a.templateFamily ?? "") ?? 0) - (recentFamilies.get(b.templateFamily ?? "") ?? 0) ||
        (patternCounts.get(a.questionType) ?? 0) - (patternCounts.get(b.questionType) ?? 0) ||
        a.id.localeCompare(b.id)
      );
      const item = candidates.shift();
      if (!item || seen.has(item.id) || (item.fingerprint && seen.has(item.fingerprint)) ||
          (item.templateFamily && (templateCounts.get(item.templateFamily) ?? 0) >= familyLimit)) continue;
      seen.add(item.id);
      if (item.fingerprint) seen.add(item.fingerprint);
      const topicId = item.topicId ?? "";
      chapterCounts.set(item.chapterId, (chapterCounts.get(item.chapterId) ?? 0) + 1);
      topicCounts.set(topicId, (topicCounts.get(topicId) ?? 0) + 1);
      patternCounts.set(item.questionType, (patternCounts.get(item.questionType) ?? 0) + 1);
      if (item.templateFamily) templateCounts.set(item.templateFamily, (templateCounts.get(item.templateFamily) ?? 0) + 1);
      selected.push(item);
      available += 1;
    }
    if (available < quota) gaps.push({ subject, level, needed: quota, available });
  }
  return { selected, gaps };
}
