import { describe, expect, it } from "vitest";
import {
  computeExamDeadlines,
  evaluateSkipEligibility,
  getISTParts,
  resolveAuthoritativeExamStatus,
} from "@/lib/scheduling/ist-clock";

describe("Asia/Kolkata Skip Rules & Fixed Exam Timers", () => {
  it("computes IST dateKey and transitions ISO weekKey exactly at Monday 00:00 IST", () => {
    // Sunday 2026-12-06 23:55 IST = 2026-12-06T18:25:00Z
    const sunNight = new Date("2026-12-06T18:25:00.000Z");
    const monMorning = new Date("2026-12-06T18:35:00.000Z"); // Monday 2026-12-07 00:05 IST

    const sunParts = getISTParts(sunNight);
    const monParts = getISTParts(monMorning);

    expect(sunParts.dateKey).toBe("2026-12-06");
    expect(sunParts.dayOfWeek).toBe(0); // Sunday
    expect(monParts.dateKey).toBe("2026-12-07");
    expect(monParts.dayOfWeek).toBe(1); // Monday
    expect(monParts.weekKey).not.toBe(sunParts.weekKey);
  });

  it("strictly blocks skipping on Sunday even with 3 skips remaining", () => {
    const sundayIST = new Date("2026-12-06T06:00:00.000Z"); // 11:30 AM IST Sunday
    const result = evaluateSkipEligibility({
      now: sundayIST,
      skipRecord: null,
      attemptStatus: "available",
      startedAt: null,
    });
    expect(result.isSunday).toBe(true);
    expect(result.eligible).toBe(false);
    expect(result.remainingSkips).toBe(3);
  });

  it("allows up to 3 skips Mon-Sat, blocks 4th, and blocks after exam starts", () => {
    const tuesdayIST = new Date("2026-12-08T06:00:00.000Z"); // Tuesday IST
    const ist = getISTParts(tuesdayIST);

    const eligible = evaluateSkipEligibility({
      now: tuesdayIST,
      skipRecord: {
        weekKey: ist.weekKey,
        skipsUsed: 2,
        weeklyAllowance: 3,
        skippedDates: ["2026-12-07"],
      },
      attemptStatus: "available",
      startedAt: null,
      assignedDateKey: ist.dateKey,
    });
    expect(eligible.eligible).toBe(true);
    expect(eligible.remainingSkips).toBe(1);

    const exhausted = evaluateSkipEligibility({
      now: tuesdayIST,
      skipRecord: {
        weekKey: ist.weekKey,
        skipsUsed: 3,
        weeklyAllowance: 3,
        skippedDates: ["2026-12-07"],
      },
      attemptStatus: "available",
      startedAt: null,
      assignedDateKey: ist.dateKey,
    });
    expect(exhausted.eligible).toBe(false);

    const started = evaluateSkipEligibility({
      now: tuesdayIST,
      skipRecord: null,
      attemptStatus: "in_progress",
      startedAt: "2026-12-08T05:00:00.000Z",
    });
    expect(started.eligible).toBe(false);
  });

  it("enforces fixed 120-min main + 30-min grace -> awaiting_omr at 150-min mark", () => {
    const start = new Date("2026-12-08T04:00:00.000Z");
    const deadlines = computeExamDeadlines(start);

    // At +119 min: still in_progress
    const at119 = resolveAuthoritativeExamStatus({
      currentStatus: "in_progress",
      ...deadlines,
      now: new Date(start.getTime() + 119 * 60_000),
    });
    expect(at119.status).toBe("in_progress");
    expect(at119.isGracePeriod).toBe(false);

    // At +125 min: automatic grace_period
    const at125 = resolveAuthoritativeExamStatus({
      currentStatus: "in_progress",
      ...deadlines,
      now: new Date(start.getTime() + 125 * 60_000),
    });
    expect(at125.status).toBe("grace_period");
    expect(at125.isGracePeriod).toBe(true);
    expect(at125.remainingTotalSeconds).toBe(25 * 60);

    // At +150 min: auto-expired -> awaiting_omr
    const at150 = resolveAuthoritativeExamStatus({
      currentStatus: "grace_period",
      ...deadlines,
      now: new Date(start.getTime() + 150 * 60_000),
    });
    expect(at150.status).toBe("awaiting_omr");
    expect(at150.isExpired).toBe(true);
  });
});
