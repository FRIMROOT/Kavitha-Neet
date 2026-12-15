import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { recordQuestionInventoryChanges } from "@/lib/questions/question-inventory";
import { ReportQuestionSchema } from "@/schemas/api-schemas";

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = ReportQuestionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid report payload", issues: parsed.error.issues }, { status: 400 });
  }

  const db = getAdminDb();
  const attemptId = parsed.data.attemptId;
  if (!attemptId || !/^(?!__.*__$)[\w-]{1,150}$/.test(attemptId) || !/^(?!__.*__$)[\w-]{1,150}$/.test(parsed.data.questionId)) {
    return NextResponse.json({ error: "Report a question from a completed result." }, { status: 400 });
  }
  const attempt = (await db.collection("examAttempts").doc(attemptId).get()).data();
  if (attempt?.studentId !== auth.user.uid || attempt.status !== "completed") {
    return NextResponse.json({ error: "Completed result not found." }, { status: 404 });
  }
  const paper = (await db.collection("exams").doc(attempt.examId).get()).data();
  if (!Array.isArray(paper?.questions) || !paper.questions.some((question) => question.id === parsed.data.questionId)) {
    return NextResponse.json({ error: "Question is not in this result." }, { status: 404 });
  }
  const now = new Date().toISOString();
  const reportId = `rep_${crypto.randomUUID().slice(0, 12)}`;

  await db.runTransaction(async (tx) => {
    const questionRef = db.collection("questions").doc(parsed.data.questionId);
    const question = (await tx.get(questionRef)).data();
    tx.set(db.collection("questionReports").doc(reportId), {
      id: reportId,
      studentId: auth.user.uid,
      questionId: parsed.data.questionId,
      attemptId: parsed.data.attemptId ?? null,
      reason: parsed.data.reason,
      details: parsed.data.details,
      status: "quarantined_for_verification",
      createdAt: now,
    });
    tx.update(questionRef, { validationStatus: "quarantined", updatedAt: now });
    recordQuestionInventoryChanges(db, tx, [[question, undefined]]);
    tx.set(db.collection("systemAlerts").doc(`alert_${reportId}`), {
      id: `alert_${reportId}`,
      severity: "warning",
      category: "question_fault",
      message: `Question ${parsed.data.questionId} quarantined after student report (${parsed.data.reason}).`,
      resolved: false,
      createdAt: now,
    });
  });
  return NextResponse.json({ ok: true, reportId, status: "quarantined" });
}
