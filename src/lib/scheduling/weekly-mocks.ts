import { addDaysToDateKey, getISTParts } from "@/lib/scheduling/ist-clock";
import type { ExamAttemptRecord } from "@/types/domain";

// Apply the new policy from the week it was requested, without assigning older debt.
export const WEEKLY_MOCK_POLICY_START = "2026-12-14";
export const WEEKLY_MOCK_TARGET = 3;
type WeeklyAttempt = Pick<ExamAttemptRecord, "assignedDate" | "status">;

export function weeklyMockProgress(attempts: WeeklyAttempt[], now = new Date()) {
  const ist = getISTParts(now);
  const weekStart = addDaysToDateKey(ist.dateKey, -((ist.dayOfWeek + 6) % 7));
  const sunday = addDaysToDateKey(weekStart, 6);
  const weekdayTarget = WEEKLY_MOCK_TARGET - 1;
  const completed = new Set(attempts.filter((attempt) => attempt.status === "completed").map((attempt) => attempt.assignedDate));
  let carryIn = 0;
  let weekdayCompleted = 0;
  let sundayCompleted = false;
  for (let monday = WEEKLY_MOCK_POLICY_START; monday <= weekStart; monday = addDaysToDateKey(monday, 7)) {
    weekdayCompleted = Array.from({ length: 6 }, (_, i) => addDaysToDateKey(monday, i)).filter((date) => completed.has(date)).length;
    sundayCompleted = completed.has(addDaysToDateKey(monday, 6));
    if (monday < weekStart) carryIn = Math.max(0, carryIn + weekdayTarget - weekdayCompleted) + Number(!sundayCompleted);
  }
  const remainingWeekday = Math.max(0, weekdayTarget - weekdayCompleted);
  const remainingCarry = Math.max(0, carryIn - Math.max(0, weekdayCompleted - weekdayTarget));
  const due = remainingWeekday + remainingCarry + Number(!sundayCompleted);
  const todayStatus = attempts.find((attempt) => attempt.assignedDate === ist.dateKey)?.status;
  const active = todayStatus === "in_progress" || todayStatus === "grace_period";
  const needsReminder = ist.dateKey >= WEEKLY_MOCK_POLICY_START && !active && (
    (ist.dayOfWeek === 0 && !sundayCompleted) || remainingCarry > 0 || (ist.dayOfWeek >= 5 && remainingWeekday > 0)
  );
  return { dateKey: ist.dateKey, weekStart, sunday, weekdayCompleted, sundayCompleted, remainingWeekday, carryIn, remainingCarry, due, needsReminder };
}

export type WeeklyMockProgress = ReturnType<typeof weeklyMockProgress>;
