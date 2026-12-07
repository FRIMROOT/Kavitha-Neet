import { describe, expect, it } from "vitest";
import { computeNextStreak, evaluateAchievementIds } from "@/lib/xp/progress-sync";
import { buildExplanationCacheKey } from "@/lib/ai/exam/wrong-answer-teacher";
import type { ScoreBreakdown } from "@/types/domain";

function makeBreakdown(overrides: Partial<ScoreBreakdown> = {}): ScoreBreakdown {
  return {
    totalScore: 620,
    maxScore: 720,
    percentage: 86.1,
    correctCount: 160,
    incorrectCount: 20,
    unansweredCount: 0,
    multipleMarkedCount: 0,
    marksLostToNegative: 20,
    attemptPercentage: 100,
    accuracyAmongAttempted: 88.9,
    overallCorrectnessPercent: 88.9,
    bySubject: {
      Physics: {
        subject: "Physics",
        totalQuestions: 45,
        attempted: 45,
        correct: 36,
        incorrect: 9,
        unanswered: 0,
        multipleMarked: 0,
        marks: 135,
        maxMarks: 180,
        accuracyPercent: 80,
      },
      Chemistry: {
        subject: "Chemistry",
        totalQuestions: 45,
        attempted: 45,
        correct: 38,
        incorrect: 7,
        unanswered: 0,
        multipleMarked: 0,
        marks: 145,
        maxMarks: 180,
        accuracyPercent: 84.4,
      },
      Botany: {
        subject: "Botany",
        totalQuestions: 45,
        attempted: 45,
        correct: 43,
        incorrect: 2,
        unanswered: 0,
        multipleMarked: 0,
        marks: 170,
        maxMarks: 180,
        accuracyPercent: 95.6,
      },
      Zoology: {
        subject: "Zoology",
        totalQuestions: 45,
        attempted: 45,
        correct: 43,
        incorrect: 2,
        unanswered: 0,
        multipleMarked: 0,
        marks: 170,
        maxMarks: 180,
        accuracyPercent: 95.6,
      },
    },
    byDifficulty: {
      easy: { difficulty: "easy", total: 54, correct: 52, incorrect: 2, unanswered: 0, accuracyPercent: 96.3 },
      medium: { difficulty: "medium", total: 90, correct: 80, incorrect: 10, unanswered: 0, accuracyPercent: 88.9 },
      hard: { difficulty: "hard", total: 36, correct: 28, incorrect: 8, unanswered: 0, accuracyPercent: 77.8 },
    },
    weakChapters: [],
    gradedAt: "2026-12-06T00:00:00Z",
    scoringVersion: "neet_v1",
    ...overrides,
  };
}

describe("Streaks, Achievements & Explanation Cache Keys", () => {
  it("computes consecutive-day streaks, same-day idempotency, and gap resets", () => {
    const day1 = computeNextStreak({ previous: null, activeDateKey: "2026-12-01" });
    expect(day1.currentStreak).toBe(1);

    const sameDay = computeNextStreak({ previous: day1, activeDateKey: "2026-12-01" });
    expect(sameDay.currentStreak).toBe(1);

    const day2 = computeNextStreak({ previous: sameDay, activeDateKey: "2026-12-02" });
    expect(day2.currentStreak).toBe(2);
    expect(day2.longestStreak).toBe(2);

    const afterGap = computeNextStreak({ previous: day2, activeDateKey: "2026-12-05" });
    expect(afterGap.currentStreak).toBe(1);
    expect(afterGap.longestStreak).toBe(2);
  });

  it("evaluates and unlocks eligible NEET achievements without duplicates", () => {
    const unlocked = evaluateAchievementIds({
      alreadyUnlocked: new Set(["first_steps"]),
      currentStreak: 7,
      masteredMistakesCount: 10,
      completedExamsCount: 1,
      completedQuizzesCount: 2,
      examBreakdown: makeBreakdown(),
      isSundayExam: true,
      isPersonalBest: true,
    });

    expect(unlocked).not.toContain("first_steps");
    expect(unlocked).toContain("first_full_exam");
    expect(unlocked).toContain("sunday_warrior");
    expect(unlocked).toContain("seven_day_learner");
    expect(unlocked).toContain("physics_explorer");
    expect(unlocked).toContain("chemistry_master");
    expect(unlocked).toContain("biology_specialist");
    expect(unlocked).toContain("mistake_crusher");
    expect(unlocked).toContain("personal_best");
    expect(unlocked).toContain("club_500");
    expect(unlocked).toContain("club_600");
    expect(unlocked).not.toContain("club_650");
  });

  it("builds deterministic explanation cache keys per question, version, option, and language", () => {
    expect(buildExplanationCacheKey("q_12", 2, 3, "ta-en")).toBe("q_12_v2_opt3_ta-en");
    expect(buildExplanationCacheKey("q_12", 2, null, "en")).toBe("q_12_v2_opt0_en");
  });
});
