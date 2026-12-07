import type { TrainingLevel } from "@/types/domain";

export interface PracticeOutcome {
  trainingLevel?: TrainingLevel | null;
  status?: string;
  completedAt?: string | null;
  questionIds?: string[];
  summary?: { correct?: number; incorrect?: number; unanswered?: number };
}

export function chooseAdaptiveTrainingLevel(outcomes: PracticeOutcome[]): TrainingLevel {
  const calibrated = outcomes
    .filter((outcome) => outcome.status === "completed" && outcome.trainingLevel && outcome.summary && outcome.questionIds?.length)
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const current = calibrated[0]?.trainingLevel ?? 2;
  const usedIds = new Set<string>();
  let correct = 0;
  let total = 0;

  for (const outcome of calibrated.slice(0, 8)) {
    if (outcome.trainingLevel !== current) break;
    const { correct: right = 0, incorrect = 0, unanswered = 0 } = outcome.summary ?? {};
    const ids = outcome.questionIds ?? [];
    if (new Set(ids).size !== ids.length || ids.some((id) => usedIds.has(id))) continue;
    if (![right, incorrect, unanswered].every((value) => Number.isInteger(value) && value >= 0) || right + incorrect + unanswered !== ids.length) continue;
    for (const id of ids) usedIds.add(id);
    total += ids.length;
    correct += right;
  }

  if (total >= 5 && correct / total < 0.5) return Math.max(1, current - 1) as TrainingLevel;
  if (total >= 15 && correct / total >= 0.8) return Math.min(5, current + 1) as TrainingLevel;
  return current;
}
