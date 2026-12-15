import { describe, expect, it } from "vitest";
import { weeklyMockProgress } from "@/lib/scheduling/weekly-mocks";

const completed = (...dates: string[]) => dates.map((assignedDate) => ({ assignedDate, status: "completed" as const }));

describe("weekly full NEET mocks", () => {
  it("reserves a required Sunday even when three weekday mocks are finished", () => {
    const now = new Date("2026-12-20T05:00:00Z");
    const attempts = completed("2026-12-14", "2026-12-15", "2026-12-16");
    expect(weeklyMockProgress(attempts, now)).toMatchObject({ due: 1, remainingWeekday: 0, sundayCompleted: false, needsReminder: true });
    expect(weeklyMockProgress([...attempts, ...completed("2026-12-20")], now)).toMatchObject({ due: 0, sundayCompleted: true, needsReminder: false });
  });

  it("carries misses over at Monday midnight IST and applies additional weekday mocks to them", () => {
    const now = new Date("2026-12-20T18:30:00Z");
    const prior = completed("2026-12-14", "2026-12-15");
    expect(weeklyMockProgress(prior, now)).toMatchObject({ dateKey: "2026-12-21", carryIn: 1, remainingCarry: 1, due: 4 });
    const later = new Date("2026-12-23T12:00:00Z");
    expect(weeklyMockProgress([...prior, ...completed("2026-12-21", "2026-12-22", "2026-12-23")], later)).toMatchObject({ carryIn: 1, remainingCarry: 0, due: 1 });
    expect(weeklyMockProgress([...prior, ...completed("2026-12-20")], now)).toMatchObject({ carryIn: 0, due: 3 });
  });

  it("does not count skipped, unscored, duplicate, or pre-policy papers toward the weekly target", () => {
    const attempts = [...completed("2026-12-13", "2026-12-14", "2026-12-14"),
      { assignedDate: "2026-12-15", status: "skipped" as const },
      { assignedDate: "2026-12-20", status: "review_required" as const }];
    expect(weeklyMockProgress(attempts, new Date("2026-12-20T14:00:00Z"))).toMatchObject({ weekdayCompleted: 1, sundayCompleted: false, carryIn: 0, due: 2 });
  });
});
