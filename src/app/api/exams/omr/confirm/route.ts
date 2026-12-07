import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { finalizeAndScoreExamAttempt } from "@/lib/scheduling/exam-lifecycle";
import { ConfirmOMRRequestSchema } from "@/schemas/api-schemas";
import type { OMRBubbleAnswer } from "@/types/domain";

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = ConfirmOMRRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid OMR confirmation payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const normalizedAnswers: OMRBubbleAnswer[] = parsed.data.answers.map((a) => ({
    questionNumber: a.questionNumber,
    selectedOptions: a.selectedOptions,
    status: a.status,
    confidence: a.manuallyReviewed ? 1 : 0.95,
    manuallyReviewed: Boolean(a.manuallyReviewed),
  }));

  try {
    const result = await finalizeAndScoreExamAttempt({
      studentId: auth.user.uid,
      attemptId: parsed.data.attemptId,
      reviewedUploadId: parsed.data.reviewedUploadId,
      confirmedAnswers: normalizedAnswers,
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to score exam.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
