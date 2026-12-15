import { describe, expect, it } from "vitest";
import { reminderSlot, studyReminder } from "@/lib/student/reminder-schedule";
import { PushSubscriptionSchema } from "@/lib/student/web-push";

const base = { hour: 8, minute: 0, opened: false, quizDone: false, practiceDone: false,
  weekdayMockDue: true, sundayMockDue: false, carryover: 0, mockRunning: false, revisionDue: true };

describe("study reminder slots", () => {
  it("starts at 8 AM and ends with the 10 PM slot", () => {
    expect(reminderSlot(7, 30)).toBeNull();
    expect(reminderSlot(8, 0)).toBe("quiz");
    expect(reminderSlot(8, 1)).toBeNull();
    expect(reminderSlot(21, 30)).toBe("revision");
    expect(reminderSlot(22, 0)).toBe("quiz");
    expect(reminderSlot(22, 30)).toBeNull();
  });

  it("spaces the four routine reminders by 30 minutes and suppresses completed work", () => {
    const prepare = (hour: number, minute: number) => studyReminder({ ...base, hour, minute })?.path;
    expect([prepare(8, 0), prepare(8, 30), prepare(9, 0), prepare(9, 30), prepare(10, 0)]).toEqual([
      "/student/quizzes", "/student/practice", "/student/exams", "/student/revision",
      "/student/quizzes",
    ]);
    expect(studyReminder({ ...base, quizDone: true })).toBeNull();
    expect(studyReminder({ ...base, minute: 30, practiceDone: true })).toBeNull();
    expect(studyReminder({ ...base, hour: 9, weekdayMockDue: false })).toBeNull();
    expect(studyReminder({ ...base, hour: 9, minute: 30, revisionDue: false })).toBeNull();
    expect(studyReminder({ ...base, mockRunning: true })).toBeNull();
  });

  it("combines the 8 PM conditions and repeats only while carried mocks are outstanding", () => {
    const late = { ...base, hour: 20 };
    expect(studyReminder(late)?.path).toBe("/student/dashboard");
    expect(studyReminder({ ...late, opened: true })).toBeNull();
    const combined = studyReminder({ ...late, sundayMockDue: true, carryover: 2 });
    expect(combined?.path).toBe("/student/exams");
    expect(combined?.body).toContain("mandatory Sunday mock");
    expect(combined?.body).toContain("2 mocks are still due");
    expect(combined?.body).toContain("today's study");
    expect(studyReminder({ ...late, sundayMockDue: true, mockRunning: true })).toBeNull();
    expect(studyReminder({ ...late, opened: true, carryover: 1 })?.body).toContain("still due");
    expect(studyReminder({ ...late, minute: 30 })?.path).toBe("/student/practice");
  });

  it("restricts accepted subscription URLs to the push service", () => {
    const keys = { p256dh: "A".repeat(87), auth: "A".repeat(22) };
    expect(PushSubscriptionSchema.safeParse({ endpoint: "https://fcm.googleapis.com/fcm/send/dummy:token", keys }).success).toBe(true);
    expect(PushSubscriptionSchema.safeParse({ endpoint: "https://fcm.googleapis.com.invalid/fcm/send/dummy", keys }).success).toBe(false);
  });
});
