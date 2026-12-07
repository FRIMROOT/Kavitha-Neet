import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { computeNextRevisionSchedule } from "@/lib/revision/spaced-repetition";
import { buildXPEvent, calculateLevelProgress } from "@/lib/xp/xp-engine";
import { syncStudentProgress } from "@/lib/xp/progress-sync";
import type { RevisionTask, UserProfile } from "@/types/domain";

export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const db = getAdminDb();
  const nowIso = new Date().toISOString();
  const [tasksSnap, masterySnap] = await Promise.all([
    db.collection("revisionTasks").where("studentId", "==", auth.user.uid).limit(60).get(),
    db.collection("masteryStats").where("studentId", "==", auth.user.uid).limit(40).get(),
  ]);

  const tasks: RevisionTask[] = [];
  const reactivateBatch = db.batch();
  let reactivated = 0;

  for (const doc of tasksSnap.docs) {
    const task = doc.data() as RevisionTask;
    // Re-activate spaced repetition tasks whose scheduled review date has arrived
    if (task.status === "completed" && task.dueAt && task.dueAt <= nowIso) {
      reactivateBatch.update(doc.ref, { status: "pending" });
      reactivated += 1;
      tasks.push({ ...task, status: "pending" });
    } else {
      tasks.push(task);
    }
  }
  if (reactivated > 0) {
    await reactivateBatch.commit();
  }

  const weakChapters = masterySnap.docs
    .map((d) => d.data() as { chapterId: string; chapterName: string; subject: string; masteryPercent: number })
    .filter((c) => c.masteryPercent < 65)
    .sort((a, b) => a.masteryPercent - b.masteryPercent);

  return NextResponse.json({ tasks, weakChapters });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const body = (await req.json().catch(() => null)) as { taskId?: string; mastered?: boolean } | null;
  if (!body?.taskId) {
    return NextResponse.json({ error: "taskId required." }, { status: 400 });
  }

  const db = getAdminDb();
  const ref = db.collection("revisionTasks").doc(body.taskId);
  const snap = await ref.get();
  if (!snap.exists) return NextResponse.json({ error: "Revision task not found." }, { status: 404 });

  const task = snap.data() as RevisionTask;
  if (task.studentId !== auth.user.uid) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const now = new Date().toISOString();
  const next = computeNextRevisionSchedule({
    currentIntervalDays: task.intervalDays || 1,
    isCorrect: body.mastered ?? true,
    repeatCount: 1,
  });

  await ref.update({
    status: "completed",
    intervalDays: next.nextIntervalDays,
    dueAt: next.nextRevisionAt,
    completedAt: now,
  });

  const ev = buildXPEvent({
    studentId: auth.user.uid,
    action: "revisionCompleted",
    idempotencyKey: `rev_done_${task.id}_${now.slice(0, 10)}`,
  });

  const existingEv = await db.collection("xpEvents").doc(ev.id).get();
  let xpAwarded = 0;
  if (!existingEv.exists) {
    const userRef = db.collection("users").doc(auth.user.uid);
    const user = (await userRef.get()).data() as UserProfile;
    const totalXp = (user.totalXp || 0) + ev.xp;
    await db.collection("xpEvents").doc(ev.id).set(ev);
    await userRef.update({ totalXp, level: calculateLevelProgress(totalXp).level, updatedAt: now });
    xpAwarded = ev.xp;
  }

  await syncStudentProgress({ studentId: auth.user.uid });

  return NextResponse.json({ ok: true, nextIntervalDays: next.nextIntervalDays, xpAwarded });
}
