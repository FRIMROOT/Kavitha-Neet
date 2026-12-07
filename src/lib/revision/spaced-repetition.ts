import { APP_CONFIG } from "@/config/app-config";
import type { MistakeRecord, MistakeStatus, ProtectedAnswerKey, SanitizedQuestion } from "@/types/domain";

const INTERVALS = APP_CONFIG.revisionIntervalsDays; // [1, 3, 7, 14, 30]

/**
 * Merges a newly observed wrong/multiple-marked answer into any existing mistake
 * record without erasing repeatCount or attemptHistory.
 */
export function buildMergedMistakeRecord(params: {
  studentId: string;
  question: Pick<SanitizedQuestion, "id" | "version" | "subject" | "chapterId" | "chapterName" | "topic">;
  answerKey: Pick<ProtectedAnswerKey, "correctOption" | "explanation">;
  selectedOption: number | null;
  attemptedAt: string;
  source: "exam" | "quiz";
  existing?: MistakeRecord | null;
}): MistakeRecord {
  const prevRepeat = params.existing?.repeatCount ?? 0;
  const repeatCount = prevRepeat + 1;
  const nextRev = computeNextRevisionSchedule({
    currentIntervalDays: INTERVALS[0],
    isCorrect: false,
    repeatCount,
    fromDate: new Date(params.attemptedAt),
  });
  const priorHistory = params.existing?.attemptHistory ?? [];

  return {
    id: `${params.studentId}_${params.question.id}`,
    studentId: params.studentId,
    questionId: params.question.id,
    questionVersion: params.question.version,
    subject: params.question.subject,
    chapterId: params.question.chapterId,
    chapterName: params.question.chapterName,
    topic: params.question.topic,
    selectedOption: params.selectedOption,
    correctOption: params.answerKey.correctOption,
    explanation: params.answerKey.explanation,
    repeatCount,
    status: repeatCount > 1 ? "needs_revision" : "new_mistake",
    intervalDays: nextRev.nextIntervalDays,
    lastAttemptedAt: params.attemptedAt,
    nextRevisionAt: nextRev.nextRevisionAt,
    attemptHistory: [
      ...priorHistory.slice(-14),
      {
        attemptedAt: params.attemptedAt,
        selectedOption: params.selectedOption,
        isCorrect: false,
        source: params.source,
      },
    ],
  };
}

export function computeNextRevisionSchedule(params: {
  currentIntervalDays: number;
  isCorrect: boolean;
  repeatCount: number;
  fromDate?: Date;
}): {
  nextIntervalDays: number;
  nextRevisionAt: string;
  nextStatus: MistakeStatus;
} {
  const baseDate = params.fromDate ?? new Date();
  let nextIntervalDays: number;
  let nextStatus: MistakeStatus;

  if (!params.isCorrect) {
    nextIntervalDays = INTERVALS[0]; // Reset to 1 day on miss
    nextStatus = "needs_revision";
  } else {
    const idx = INTERVALS.findIndex((d) => d >= params.currentIntervalDays);
    if (idx === -1 || idx >= INTERVALS.length - 1) {
      nextIntervalDays = INTERVALS[INTERVALS.length - 1];
      nextStatus = "mastered";
    } else {
      nextIntervalDays = INTERVALS[idx + 1];
      nextStatus = nextIntervalDays >= 14 ? "mastered" : "improving";
    }
  }

  const nextDate = new Date(baseDate.getTime() + nextIntervalDays * 86400 * 1000);
  return {
    nextIntervalDays,
    nextRevisionAt: nextDate.toISOString(),
    nextStatus,
  };
}

export function computeChapterMastery(params: {
  totalAttempted: number;
  totalCorrect: number;
  recentCorrectRate?: number;
}): number {
  if (params.totalAttempted <= 0) return 0;
  const overall = (params.totalCorrect / params.totalAttempted) * 100;
  // Confidence dampening for very small sample sizes (< 5 questions)
  const confidenceFactor = Math.min(1, params.totalAttempted / 5);
  const blended =
    params.recentCorrectRate !== undefined
      ? overall * 0.6 + params.recentCorrectRate * 0.4
      : overall;
  return Math.round(blended * confidenceFactor * 10) / 10;
}
