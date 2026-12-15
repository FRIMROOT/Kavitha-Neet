import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { sendNotification } from "web-push";
import { getAdminDb } from "@/lib/firebase/admin";
import { addDaysToDateKey, getISTParts, resolveAuthoritativeExamStatus } from "@/lib/scheduling/ist-clock";
import { WEEKLY_MOCK_POLICY_START, weeklyMockProgress } from "@/lib/scheduling/weekly-mocks";
import { authorizeMaintenance } from "@/lib/security/maintenance-auth";
import { reminderSlot, studyReminder } from "@/lib/student/reminder-schedule";
import { getStudyPushKeys, PushSubscriptionSchema } from "@/lib/student/web-push";
import type { ExamAttemptRecord } from "@/types/domain";

export async function POST(req: NextRequest) {
  if (!await authorizeMaintenance(req.headers.get("authorization"))) return NextResponse.json({ error: "Unauthorized reminder trigger." }, { status: 401 });
  const keys = getStudyPushKeys();
  if (!keys) return NextResponse.json({ error: "Study reminders are unavailable." }, { status: 503 });
  const now = new Date();
  const scheduled = new Date(req.headers.get("x-cloudscheduler-scheduletime") || now.toISOString());
  const delay = +now - +scheduled;
  if (!Number.isFinite(delay) || delay < -60_000 || delay > 15 * 60_000) return NextResponse.json({ ok: true, skipped: "stale_run" });
  const ist = getISTParts(scheduled);
  const category = reminderSlot(ist.hour, ist.minute);
  if (!category || (ist.hour === 22 && delay > 60_000)) {
    return NextResponse.json({ ok: true, skipped: "outside_reminder_slot" });
  }

  const db = getAdminDb();
  const students = await db.collection("studentReminders").where("enabled", "==", true).limit(5).get();
  let sent = 0, failed = 0;
  for (const device of students.docs) {
    const state = device.data();
    const subscription = PushSubscriptionSchema.safeParse(state.subscription);
    if (!subscription.success) continue;
    const slot = `${ist.dateKey}_${ist.hour}_${ist.minute}`;
    if (state.sentSlots?.[slot]) continue;
    const scheduleExam = category === "evening" || category === "fullTest";
    const completedQuizzes = category === "quiz" || category === "practice" ? await db.collection("quizAttempts").where("studentId", "==", device.id)
      .where("completedAt", ">=", new Date(`${ist.dateKey}T00:00:00+05:30`).toISOString())
      .where("completedAt", "<", new Date(`${addDaysToDateKey(ist.dateKey, 1)}T00:00:00+05:30`).toISOString())
      .orderBy("completedAt", "desc").select("mode", "status").get() : null;
    const exams = scheduleExam ? await db.collection("examAttempts").where("studentId", "==", device.id)
      .where("assignedDate", ">=", WEEKLY_MOCK_POLICY_START).orderBy("assignedDate", "desc")
      .select("assignedDate", "status", "startedAt", "mainDeadline", "finalDeadline", "scoreBreakdown.totalScore").get() : null;
    const attempts = (exams?.docs ?? []).map((doc) => doc.data() as ExamAttemptRecord)
      .filter((exam) => exam.status !== "completed" || Number.isFinite(exam.scoreBreakdown?.totalScore));
    const weekly = weeklyMockProgress(attempts, scheduled);
    const isRunning = (exam: ExamAttemptRecord) => {
      const { status } = resolveAuthoritativeExamStatus({ currentStatus: exam.status, startedAt: exam.startedAt, mainDeadline: exam.mainDeadline, finalDeadline: exam.finalDeadline, now });
      return status === "in_progress" || status === "grace_period";
    };
    const running = attempts.some(isRunning);
    const revisionDue = category === "revision"
      ? !(await db.collection("revisionTasks").where("studentId", "==", device.id).where("status", "==", "pending")
        .where("dueAt", "<=", scheduled.toISOString()).limit(1).get()).empty : false;
    const completed = (completedQuizzes?.docs ?? []).filter((doc) => doc.get("status") === "completed");
    const sunday = ist.dayOfWeek === 0;
    const messageFor = (opened: boolean) => studyReminder({
      hour: ist.hour, minute: ist.minute, opened,
      quizDone: completed.some((doc) => doc.get("mode") === "daily_quiz"), practiceDone: completed.some((doc) => doc.get("mode") !== "daily_quiz"),
      weekdayMockDue: !sunday && weekly.remainingWeekday > 0,
      sundayMockDue: sunday && !weekly.sundayCompleted, carryover: weekly.remainingCarry, mockRunning: running, revisionDue,
    });
    if (!messageFor(state.lastOpenedDate === ist.dateKey)) continue;
    if (!scheduleExam) {
      const active = await db.collection("examAttempts").where("studentId", "==", device.id)
        .where("status", "in", ["in_progress", "grace_period"]).limit(3)
        .select("status", "startedAt", "mainDeadline", "finalDeadline").get();
      if (active.docs.some((doc) => isRunning(doc.data() as ExamAttemptRecord))) continue;
    }
    const claim = randomUUID();
    const message = await db.runTransaction(async (tx) => {
      const current = (await tx.get(device.ref)).data();
      if (!current?.enabled || current.subscription?.endpoint !== subscription.data.endpoint || current.sentSlots?.[slot]) return null;
      const message = messageFor(current.lastOpenedDate === ist.dateKey);
      if (!message) return null;
      const earlier = Object.fromEntries(Object.entries(current.sentSlots ?? {}).filter(([id]) => id.startsWith(ist.dateKey)));
      tx.update(device.ref, { sentSlots: { ...earlier, [slot]: claim } });
      return message;
    });
    if (!message) continue;
    try {
      await sendNotification(subscription.data, JSON.stringify({ ...message, tag: `neet-${slot}` }), {
        vapidDetails: { ...keys, subject: "https://kavitha-neet-preview--gurudev-f047e.asia-east1.hosted.app" },
        TTL: ist.hour === 22 ? 60 : 25 * 60, urgency: category === "evening" ? "high" : "normal", timeout: 10_000,
      });
      sent++;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      await db.runTransaction(async (tx) => {
        const current = (await tx.get(device.ref)).data();
        if (current?.sentSlots?.[slot] !== claim || current.subscription?.endpoint !== subscription.data.endpoint) return;
        const { [slot]: discarded, ...sentSlots } = current.sentSlots;
        void discarded;
        tx.update(device.ref, { sentSlots, ...(status === 404 || status === 410 ? { enabled: false } : {}) });
      });
      if (status !== 404 && status !== 410) failed++;
    }
  }
  return NextResponse.json({ ok: failed === 0, enrolled: students.size, sent, failed }, { status: failed ? 503 : 200 });
}
