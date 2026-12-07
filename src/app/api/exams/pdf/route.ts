import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { generateQuestionBookletPdf } from "@/lib/exams/question-booklet-pdf";
import { getTodayExamState } from "@/lib/scheduling/exam-lifecycle";
import type { ExamAttemptRecord, ExamRecord } from "@/types/domain";

const ALLOWED_PDF_STATUSES = new Set([
  "in_progress",
  "grace_period",
  "awaiting_omr",
  "omr_uploaded",
  "recognizing",
  "review_required",
  "evaluating",
  "completed",
]);

/**
 * Generates a printable A4 PDF question booklet (strictly no answer keys!)
 * Only accessible to students for exams where they hold an active or completed attempt.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student", "guardian"]);
  if ("error" in auth) return auth.error;

  const examIdParam = req.nextUrl.searchParams.get("examId");
  const db = getAdminDb();
  let exam: ExamRecord | null = null;

  if (examIdParam) {
    if (auth.user.role === "student") {
      const attSnap = await db
        .collection("examAttempts")
        .where("studentId", "==", auth.user.uid)
        .where("examId", "==", examIdParam)
        .limit(1)
        .get();
      if (attSnap.empty) {
        return NextResponse.json(
          { error: "Start the examination before downloading its question booklet." },
          { status: 403 }
        );
      }
      const attempt = attSnap.docs[0].data() as ExamAttemptRecord;
      if (!ALLOWED_PDF_STATUSES.has(attempt.status)) {
        return NextResponse.json(
          { error: `Question paper PDF unavailable for status '${attempt.status}'.` },
          { status: 403 }
        );
      }
    }
    const snap = await db.collection("exams").doc(examIdParam).get();
    if (snap.exists) exam = snap.data() as ExamRecord;
  } else {
    const today = await getTodayExamState(auth.user.uid);
    if (auth.user.role === "student") {
      if (!today.attempt || !ALLOWED_PDF_STATUSES.has(today.attempt.status)) {
        return NextResponse.json(
          { error: "Start today's examination before downloading its question booklet." },
          { status: 403 }
        );
      }
    }
    exam = today.exam;
  }

  if (!exam) {
    return NextResponse.json({ error: "Exam booklet not available." }, { status: 404 });
  }

  const pdfBytes = await generateQuestionBookletPdf(exam);
  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="NEET_Paper_${exam.assignedDate}.pdf"`,
    },
  });
}
