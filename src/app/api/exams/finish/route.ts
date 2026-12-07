import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { FinishExamEarlySchema } from "@/schemas/api-schemas";
import type { ExamAttemptRecord } from "@/types/domain";

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = FinishExamEarlySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid attemptId" }, { status: 400 });
  }

  const db = getAdminDb();
  const ref = db.collection("examAttempts").doc(parsed.data.attemptId);
  const snap = await ref.get();
  if (!snap.exists) {
    return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
  }

  const attempt = snap.data() as ExamAttemptRecord;
  if (attempt.studentId !== auth.user.uid) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (attempt.status !== "in_progress" && attempt.status !== "grace_period") {
    return NextResponse.json({ attempt });
  }

  const now = new Date();
  const startedMs = attempt.startedAt ? new Date(attempt.startedAt).getTime() : now.getTime();
  const mainMs = attempt.mainDeadline ? new Date(attempt.mainDeadline).getTime() : now.getTime();
  const graceSecondsUsed =
    now.getTime() > mainMs ? Math.floor((now.getTime() - mainMs) / 1000) : 0;

  const updatedPatch = {
    status: "awaiting_omr" as const,
    endedAt: now.toISOString(),
    graceUsed: attempt.status === "grace_period" || graceSecondsUsed > 0,
    graceSecondsUsed,
    durationSecondsObserved: Math.max(0, Math.floor((now.getTime() - startedMs) / 1000)),
    updatedAt: now.toISOString(),
  };

  await ref.update(updatedPatch);
  return NextResponse.json({ attempt: { ...attempt, ...updatedPatch } });
}
