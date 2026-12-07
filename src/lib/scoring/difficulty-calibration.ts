import type { DifficultyLevel, TrainingLevel } from "@/types/domain";

export interface DifficultyEvidence {
  reasoningSteps: number;
  distinctConcepts: number;
  multiStepCalculation: boolean;
  interpretsData: boolean;
  plausibleDistractors: boolean;
}

export const TRAINING_LEVEL_NAMES: Record<TrainingLevel, string> = {
  1: "Foundation",
  2: "Conceptual",
  3: "NEET Standard",
  4: "NEET Advanced",
  5: "Challenge",
};

export function estimateTrainingLevel(evidence: DifficultyEvidence): TrainingLevel {
  const { reasoningSteps, distinctConcepts, multiStepCalculation, interpretsData, plausibleDistractors } = evidence;
  if (reasoningSteps <= 1 && distinctConcepts <= 1 && !multiStepCalculation && !interpretsData) return 1;
  if (!plausibleDistractors) return 2;
  if (reasoningSteps >= 4 && distinctConcepts >= 3 && (multiStepCalculation || interpretsData)) return 5;
  if (reasoningSteps >= 3 && (distinctConcepts >= 2 || multiStepCalculation || interpretsData)) return 4;
  if (reasoningSteps >= 2 && (distinctConcepts >= 2 || multiStepCalculation || interpretsData)) return 3;
  return 2;
}

export function toLegacyDifficulty(level: TrainingLevel): DifficultyLevel {
  return level <= 2 ? "easy" : level === 3 ? "medium" : "hard";
}
