import type { DifficultyLevel, SubjectName } from "@/types/domain";

export const APP_CONFIG = {
  appName: "Kavitha NEET AI",
  shortName: "Kavitha NEET",
  tagline: "Learn. Practice. Improve. Achieve.",
  timezone: process.env.APP_TIMEZONE || "Asia/Kolkata",
  syllabusVersion: "NEET_UG_2026_v2",
  blueprintVersion: "NEET_180_v1",
  omrTemplateVersion: "v1",

  exam: {
    mainDurationMinutes: Number(process.env.EXAM_MAIN_DURATION_MINUTES || 120),
    graceDurationMinutes: Number(process.env.EXAM_GRACE_DURATION_MINUTES || 30),
    totalDurationMinutes:
      Number(process.env.EXAM_MAIN_DURATION_MINUTES || 120) +
      Number(process.env.EXAM_GRACE_DURATION_MINUTES || 30),
    totalQuestions: 180 as const,
    maxMarks: 720 as const,
    marksCorrect: 4,
    marksIncorrect: -1,
    marksUnanswered: 0,
    subjectQuotas: {
      Physics: 45,
      Chemistry: 45,
      Botany: 45,
      Zoology: 45,
    } satisfies Record<SubjectName, number>,
    difficultyDistribution: {
      easy: 0.3,
      medium: 0.5,
      hard: 0.2,
    } satisfies Record<DifficultyLevel, number>,
    sourceDistribution: {
      pyq: 0.4,
      ncert_aligned: 0.3,
      ai_generated: 0.2,
      personalized_reinforcement: 0.1,
    },
  },

  skips: {
    weeklyLimit: Number(process.env.WEEKLY_SKIP_LIMIT || 3),
    sundayMandatory: process.env.SUNDAY_EXAM_MANDATORY !== "false",
  },

  ai: {
    examDailyLimit: Number(process.env.EXAM_AI_DAILY_REQUEST_LIMIT || 100),
    learningDailyLimit: Number(process.env.LEARNING_AI_DAILY_REQUEST_LIMIT || 150),
    questionBatchSize: Number(process.env.AI_QUESTION_BATCH_SIZE || 15),
    validationBatchSize: Number(process.env.AI_VALIDATION_BATCH_SIZE || 15),
    teachingBatchSize: Number(process.env.AI_TEACHING_BATCH_SIZE || 8),
    maxRetries: Number(process.env.AI_MAX_RETRIES || 2),
    timeoutMs: Number(process.env.AI_REQUEST_TIMEOUT_MS || 45000),
    cacheEnabled: process.env.AI_CACHE_ENABLED !== "false",
    reserveExamDays: Number(process.env.AI_RESERVE_EXAM_DAYS || 7),
    models: {
      examGeneration: process.env.GEMINI_EXAM_GENERATION_MODEL || "gemini-3.5-flash",
      examValidation: process.env.GEMINI_EXAM_VALIDATION_MODEL || "gemini-3.5-flash",
      omrVision: process.env.GEMINI_OMR_MODEL || "gemini-3.5-flash",
      examTeacher: process.env.GEMINI_EXAM_TEACHER_MODEL || "gemini-3.5-flash-lite",
      learningGeneration: process.env.GEMINI_LEARNING_GENERATION_MODEL || "gemini-3.5-flash-lite",
      learningValidation: process.env.GEMINI_LEARNING_VALIDATION_MODEL || "gemini-3.5-flash",
      learningTeacher: process.env.GEMINI_LEARNING_TEACHER_MODEL || "gemini-3.5-flash-lite",
      learningLive: process.env.GEMINI_LIVE_MODEL || "gemini-4-live",
    },
    pricingPer1MTokensUsd: {
      "gemini-3.5-flash": { input: 0.15, output: 0.6 },
      "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
    } as Record<string, { input: number; output: number }>,
  },

  xpRewards: {
    correctPracticeAnswer: 10,
    dailyQuizCompletion: 50,
    quickTestCompletion: 30,
    chapterTestCompletion: 50,
    fullExamCompletion: 200,
    mistakeMastered: 25,
    revisionCompleted: 20,
    dailyGoalCompleted: 50,
    weeklyGoalCompleted: 150,
    personalBest: 100,
  },

  revisionIntervalsDays: [1, 3, 7, 14, 30] as const,
};
