import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { generateStandardOMRPdf } from "@/lib/omr/omr-pdf-generator";
import { getISTParts } from "@/lib/scheduling/ist-clock";
import type { ExamRecord } from "@/types/domain";

export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student", "guardian"]);
  if ("error" in auth) return auth.error;

  const examIdParam = req.nextUrl.searchParams.get("examId");
  const db = getAdminDb();
  const ist = getISTParts();

  let exam: ExamRecord | null = null;
  if (examIdParam) {
    const snap = await db.collection("exams").doc(examIdParam).get();
    if (snap.exists) exam = snap.data() as ExamRecord;
  }

  const pdfBytes = await generateStandardOMRPdf({
    examId: exam?.id ?? `exam_${ist.dateKey.replace(/-/g, "")}`,
    bookletCode: exam?.bookletCode ?? "NS-STANDARD-A",
    studentName: auth.user.profile.displayName ?? "NEET Aspirant",
    assignedDate: exam?.assignedDate ?? ist.dateKey,
  });

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="NEET_Sprint_OMR_${exam?.assignedDate ?? ist.dateKey}.pdf"`,
    },
  });
}
