import { APP_CONFIG } from "@/config/app-config";
import type { ExamAttemptStatus, SkipRecord } from "@/types/domain";

const IST_TIMEZONE = APP_CONFIG.timezone;

export interface ISTDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dayOfWeek: number; // 0 = Sunday, 1 = Monday ... 6 = Saturday
  dateKey: string; // YYYY-MM-DD
  weekKey: string; // YYYY-Www (Monday-based ISO week in IST)
  monthKey: string; // YYYY-MM
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getISTParts(date: Date = new Date()): ISTDateParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour === "24" ? "0" : map.hour);
  const minute = Number(map.minute);
  const second = Number(map.second);
  const dayOfWeek = WEEKDAY_MAP[map.weekday] ?? 0;

  const dateKey = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const monthKey = `${year}-${String(month).padStart(2, "0")}`;
  const weekKey = computeMondayWeekKey(year, month, day);

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dayOfWeek,
    dateKey,
    weekKey,
    monthKey,
  };
}

/**
 * Computes ISO week key (YYYY-Www) using UTC calendar arithmetic on the IST local date,
 * guaranteeing Monday 00:00 IST immediately transitions to the new weekKey.
 */
export function computeMondayWeekKey(year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month - 1, day));
  const dayNum = d.getUTCDay() || 7; // Monday=1 ... Sunday=7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export interface SkipEligibilityResult {
  eligible: boolean;
  reason?: string;
  remainingSkips: number;
  isSunday: boolean;
  weekKey: string;
}

export function evaluateSkipEligibility(params: {
  now?: Date;
  skipRecord: Pick<SkipRecord, "weekKey" | "skipsUsed" | "weeklyAllowance" | "skippedDates"> | null;
  attemptStatus: ExamAttemptStatus | null;
  startedAt: string | null;
  assignedDateKey?: string;
}): SkipEligibilityResult {
  const now = params.now ?? new Date();
  const ist = getISTParts(now);
  const allowance = APP_CONFIG.skips.weeklyLimit;

  const activeRecord =
    params.skipRecord && params.skipRecord.weekKey === ist.weekKey
      ? params.skipRecord
      : { weekKey: ist.weekKey, skipsUsed: 0, weeklyAllowance: allowance, skippedDates: [] };

  const remainingSkips = Math.max(0, activeRecord.weeklyAllowance - activeRecord.skipsUsed);
  const isSunday = ist.dayOfWeek === 0;

  if (APP_CONFIG.skips.sundayMandatory && isSunday) {
    return {
      eligible: false,
      reason: "Sunday daily NEET examinations are mandatory and cannot be skipped.",
      remainingSkips,
      isSunday: true,
      weekKey: ist.weekKey,
    };
  }

  if (params.startedAt || (params.attemptStatus && !["scheduled", "available"].includes(params.attemptStatus))) {
    return {
      eligible: false,
      reason: "An examination cannot be skipped after it has started or already finalized.",
      remainingSkips,
      isSunday,
      weekKey: ist.weekKey,
    };
  }

  const targetDate = params.assignedDateKey ?? ist.dateKey;
  if (activeRecord.skippedDates.includes(targetDate)) {
    return {
      eligible: false,
      reason: "Today's examination has already been skipped.",
      remainingSkips,
      isSunday,
      weekKey: ist.weekKey,
    };
  }

  if (remainingSkips <= 0) {
    return {
      eligible: false,
      reason: `Weekly skip limit (${allowance}) reached. Resets Monday 12:00 AM IST.`,
      remainingSkips: 0,
      isSunday,
      weekKey: ist.weekKey,
    };
  }

  return {
    eligible: true,
    remainingSkips,
    isSunday,
    weekKey: ist.weekKey,
  };
}

export interface ComputedDeadlines {
  startedAt: string;
  mainDeadline: string;
  finalDeadline: string;
}

export function computeExamDeadlines(startedAtDate: Date): ComputedDeadlines {
  const mainMs = APP_CONFIG.exam.mainDurationMinutes * 60 * 1000;
  const graceMs = APP_CONFIG.exam.graceDurationMinutes * 60 * 1000;
  return {
    startedAt: startedAtDate.toISOString(),
    mainDeadline: new Date(startedAtDate.getTime() + mainMs).toISOString(),
    finalDeadline: new Date(startedAtDate.getTime() + mainMs + graceMs).toISOString(),
  };
}

export function resolveAuthoritativeExamStatus(params: {
  currentStatus: ExamAttemptStatus;
  startedAt: string | null;
  mainDeadline: string | null;
  finalDeadline: string | null;
  now?: Date;
}): {
  status: ExamAttemptStatus;
  remainingMainSeconds: number;
  remainingTotalSeconds: number;
  isGracePeriod: boolean;
  isExpired: boolean;
} {
  const nowMs = (params.now ?? new Date()).getTime();
  const { currentStatus, mainDeadline, finalDeadline } = params;

  if (currentStatus !== "in_progress" && currentStatus !== "grace_period") {
    return {
      status: currentStatus,
      remainingMainSeconds: 0,
      remainingTotalSeconds: 0,
      isGracePeriod: false,
      isExpired: ["awaiting_omr", "omr_uploaded", "recognizing", "review_required", "evaluating", "completed"].includes(
        currentStatus
      ),
    };
  }

  if (!mainDeadline || !finalDeadline) {
    return {
      status: currentStatus,
      remainingMainSeconds: 0,
      remainingTotalSeconds: 0,
      isGracePeriod: false,
      isExpired: false,
    };
  }

  const mainMs = new Date(mainDeadline).getTime();
  const finalMs = new Date(finalDeadline).getTime();
  const remainingMainSeconds = Math.max(0, Math.floor((mainMs - nowMs) / 1000));
  const remainingTotalSeconds = Math.max(0, Math.floor((finalMs - nowMs) / 1000));

  if (nowMs >= finalMs) {
    return {
      status: "awaiting_omr",
      remainingMainSeconds: 0,
      remainingTotalSeconds: 0,
      isGracePeriod: false,
      isExpired: true,
    };
  }

  if (nowMs >= mainMs) {
    return {
      status: "grace_period",
      remainingMainSeconds: 0,
      remainingTotalSeconds,
      isGracePeriod: true,
      isExpired: false,
    };
  }

  return {
    status: "in_progress",
    remainingMainSeconds,
    remainingTotalSeconds,
    isGracePeriod: false,
    isExpired: false,
  };
}
