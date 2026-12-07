import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { getISTParts } from "@/lib/scheduling/ist-clock";
import { GoalUpsertSchema } from "@/schemas/api-schemas";
import type { GoalRecord, StudyPlan } from "@/types/domain";

export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const db = getAdminDb();
  const [goalsSnap, achSnap, userAchSnap, xpSnap] = await Promise.all([
    db.collection("goals").where("studentId", "==", auth.user.uid).get(),
    db.collection("achievements").get(),
    db.collection("userAchievements").where("studentId", "==", auth.user.uid).get(),
    db.collection("xpEvents").where("studentId", "==", auth.user.uid).get(),
  ]);

  const xpEvents = xpSnap.docs
    .map((d) => d.data() as { createdAt?: string })
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
    .slice(0, 30);

  return NextResponse.json({
    goals: goalsSnap.docs.map((d) => d.data() as GoalRecord),
    achievements: achSnap.docs.map((d) => d.data()),
    unlockedAchievements: userAchSnap.docs.map((d) => d.data()),
    xpEvents,
  });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = GoalUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid goal payload", issues: parsed.error.issues }, { status: 400 });
  }

  const db = getAdminDb();
  const id = parsed.data.id || `goal_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();

  const goal: GoalRecord = {
    id,
    studentId: auth.user.uid,
    title: parsed.data.title,
    metric: parsed.data.metric,
    targetValue: parsed.data.targetValue,
    currentValue: 0,
    unit: parsed.data.unit,
    period: parsed.data.period,
    aiRecommended: false,
    updatedAt: now,
  };

  await db.collection("goals").doc(id).set(goal, { merge: true });
  return NextResponse.json({ goal });
}

export async function PATCH(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const body = (await req.json().catch(() => null)) as {
    taskId?: string;
    completed?: boolean;
  } | null;
  if (!body?.taskId) {
    return NextResponse.json({ error: "taskId required" }, { status: 400 });
  }

  const db = getAdminDb();
  const ist = getISTParts();
  const planRef = db.collection("studyPlans").doc(`${auth.user.uid}_${ist.dateKey}`);
  const snap = await planRef.get();
  if (!snap.exists) {
    return NextResponse.json({ error: "Today's study plan not found." }, { status: 404 });
  }

  const plan = snap.data() as StudyPlan;
  const tasks = plan.tasks.map((t) =>
    t.id === body.taskId ? { ...t, completed: Boolean(body.completed) } : t
  );
  await planRef.update({ tasks });
  return NextResponse.json({ tasks });
}
