import { NextRequest, NextResponse } from "next/server";
import type { Query } from "firebase-admin/firestore";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { computeNextRevisionSchedule } from "@/lib/revision/spaced-repetition";
import { buildXPEvent, calculateLevelProgress } from "@/lib/xp/xp-engine";
import { syncStudentProgress } from "@/lib/xp/progress-sync";
import type { MistakeRecord, ProtectedAnswerKey, SanitizedQuestion, UserProfile } from "@/types/domain";

export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const db = getAdminDb();
  const subject = req.nextUrl.searchParams.get("subject");
  const status = req.nextUrl.searchParams.get("status");

  let query: Query = db
    .collection("mistakeRecords")
    .where("studentId", "==", auth.user.uid);
  if (subject && subject !== "All") query = query.where("subject", "==", subject);
  if (status && status !== "All") query = query.where("status", "==", status);

  const snap = await query.limit(100).get();
  const records = snap.docs.map((d) => d.data() as MistakeRecord);

  // Attach sanitized question stems for retrying
  const qRefs = records.slice(0, 40).map((r) => db.collection("questions").doc(r.questionId));
  const qMap: Record<string, SanitizedQuestion> = {};
  if (qRefs.length > 0) {
    const qSnaps = await db.getAll(...qRefs);
    for (const s of qSnaps) if (s.exists) qMap[s.id] = s.data() as SanitizedQuestion;
  }

  return NextResponse.json({
    mistakes: records.map((r) => ({ ...r, question: qMap[r.questionId] ?? null })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const body = (await req.json().catch(() => null)) as {
    mistakeId?: string;
    selectedOption?: number;
  } | null;

  if (!body?.mistakeId || !body.selectedOption) {
    return NextResponse.json({ error: "mistakeId and selectedOption required." }, { status: 400 });
  }

  const db = getAdminDb();
  const ref = db.collection("mistakeRecords").doc(body.mistakeId);
  const snap = await ref.get();
  if (!snap.exists) return NextResponse.json({ error: "Mistake record not found." }, { status: 404 });

  const record = snap.data() as MistakeRecord;
  if (record.studentId !== auth.user.uid) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const keySnap = await db.collection("questionAnswerKeys").doc(record.questionId).get();
  const correctOption = keySnap.exists
    ? (keySnap.data() as ProtectedAnswerKey).correctOption
    : record.correctOption;

  const isCorrect = body.selectedOption === correctOption;
  const next = computeNextRevisionSchedule({
    currentIntervalDays: record.intervalDays || 1,
    isCorrect,
    repeatCount: record.repeatCount + (isCorrect ? 0 : 1),
  });

  const now = new Date().toISOString();
  await ref.update({
    status: next.nextStatus,
    intervalDays: next.nextIntervalDays,
    nextRevisionAt: next.nextRevisionAt,
    lastAttemptedAt: now,
    repeatCount: isCorrect ? record.repeatCount : record.repeatCount + 1,
    attemptHistory: [
      ...(record.attemptHistory || []).slice(-10),
      { attemptedAt: now, selectedOption: body.selectedOption, isCorrect, source: "revision" },
    ],
  });

  let xpAwarded = 0;
  if (isCorrect && next.nextStatus === "mastered" && record.status !== "mastered") {
    const ev = buildXPEvent({
      studentId: auth.user.uid,
      action: "mistakeMastered",
      idempotencyKey: `mistake_mastered_${record.id}`,
    });
    const userRef = db.collection("users").doc(auth.user.uid);
    const userSnap = await userRef.get();
    const user = userSnap.data() as UserProfile;
    const totalXp = (user.totalXp || 0) + ev.xp;
    await db.collection("xpEvents").doc(ev.id).set(ev);
    await userRef.update({ totalXp, level: calculateLevelProgress(totalXp).level, updatedAt: now });
    xpAwarded = ev.xp;
  }

  await syncStudentProgress({ studentId: auth.user.uid });

  return NextResponse.json({
    isCorrect,
    correctOption,
    nextStatus: next.nextStatus,
    nextIntervalDays: next.nextIntervalDays,
    xpAwarded,
  });
}
