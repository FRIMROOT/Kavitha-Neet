import { APP_CONFIG } from "@/config/app-config";
import type { XPEvent } from "@/types/domain";

export interface LevelProgress {
  level: number;
  title: string;
  totalXp: number;
  currentLevelFloorXp: number;
  nextLevelXp: number;
  xpIntoCurrentLevel: number;
  xpRemainingForNextLevel: number;
  progressPercent: number;
}

const LEVEL_TITLES = [
  "Aspirant",
  "Foundation Scholar",
  "Concept Builder",
  "NCERT Explorer",
  "Precision Striker",
  "Physics Tactician",
  "Organic Alchemist",
  "Bio Maestro",
  "700+ Challenger",
  "NEET Grandmaster",
];

/**
 * Quadratic XP threshold: Level L starts at 150 * (L - 1)^2 XP.
 * L1: 0, L2: 150, L3: 600, L4: 1350, L5: 2400, ...
 */
export function xpRequiredForLevel(level: number): number {
  if (level <= 1) return 0;
  return 150 * Math.pow(level - 1, 2);
}

export function calculateLevelProgress(totalXp: number): LevelProgress {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  while (xpRequiredForLevel(level + 1) <= safeXp && level < 100) {
    level += 1;
  }

  const currentFloor = xpRequiredForLevel(level);
  const nextXp = xpRequiredForLevel(level + 1);
  const span = Math.max(1, nextXp - currentFloor);
  const into = safeXp - currentFloor;
  const remaining = Math.max(0, nextXp - safeXp);
  const title = LEVEL_TITLES[Math.min(level - 1, LEVEL_TITLES.length - 1)];

  return {
    level,
    title,
    totalXp: safeXp,
    currentLevelFloorXp: currentFloor,
    nextLevelXp: nextXp,
    xpIntoCurrentLevel: into,
    xpRemainingForNextLevel: remaining,
    progressPercent: Math.min(100, Math.round((into / span) * 100)),
  };
}

export interface AchievementDefinition {
  id: string;
  name: string;
  description: string;
  icon: string;
  tier: "bronze" | "silver" | "gold" | "platinum";
}

export const ACHIEVEMENTS: AchievementDefinition[] = [
  { id: "first_steps", name: "First Steps", description: "Complete your first practice quiz or session.", icon: "Sparkles", tier: "bronze" },
  { id: "first_full_exam", name: "First Full NEET Exam", description: "Complete your first 180-question OMR examination.", icon: "FileCheck2", tier: "silver" },
  { id: "sunday_warrior", name: "Sunday Warrior", description: "Complete a mandatory Sunday full examination.", icon: "ShieldCheck", tier: "gold" },
  { id: "seven_day_learner", name: "Seven-Day Learner", description: "Maintain a 7-day continuous study streak.", icon: "Flame", tier: "gold" },
  { id: "physics_explorer", name: "Physics Explorer", description: "Reach 75%+ accuracy in a Physics section or test.", icon: "Atom", tier: "silver" },
  { id: "chemistry_master", name: "Chemistry Master", description: "Reach 80%+ accuracy in a Chemistry section or test.", icon: "FlaskConical", tier: "silver" },
  { id: "biology_specialist", name: "Biology Specialist", description: "Score 300+ in Biology on a full mock exam.", icon: "Dna", tier: "gold" },
  { id: "accuracy_champion", name: "Accuracy Champion", description: "Achieve 90%+ accuracy in an exam or quiz (min 20 Qs).", icon: "Target", tier: "gold" },
  { id: "mistake_crusher", name: "Mistake Crusher", description: "Master 10 previously incorrect concepts in Mistake Notebook.", icon: "CheckCircle2", tier: "silver" },
  { id: "personal_best", name: "Personal Best", description: "Surpass your previous highest full examination score.", icon: "Trophy", tier: "gold" },
  { id: "club_500", name: "500 Marks Club", description: "Score 500 or above in a full NEET mock exam.", icon: "Award", tier: "silver" },
  { id: "club_600", name: "600 Marks Club", description: "Score 600 or above in a full NEET mock exam.", icon: "Medal", tier: "gold" },
  { id: "club_650", name: "650 Marks Club", description: "Score 650 or above in a full NEET mock exam.", icon: "Crown", tier: "platinum" },
  { id: "club_700", name: "700 Marks Club", description: "Score 700 or above in a full NEET mock exam.", icon: "Star", tier: "platinum" },
];

export function buildXPEvent(params: {
  studentId: string;
  action: keyof typeof APP_CONFIG.xpRewards;
  multiplier?: number;
  idempotencyKey: string;
  metadata?: Record<string, string | number>;
  createdAt?: string;
}): XPEvent {
  const base = APP_CONFIG.xpRewards[params.action];
  const xp = Math.max(0, Math.round(base * (params.multiplier ?? 1)));
  return {
    id: params.idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, "_"),
    studentId: params.studentId,
    action: params.action,
    xp,
    idempotencyKey: params.idempotencyKey,
    ...(params.metadata !== undefined ? { metadata: params.metadata } : {}),
    createdAt: params.createdAt ?? new Date().toISOString(),
  };
}
