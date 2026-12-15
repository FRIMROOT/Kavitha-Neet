import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, firestoreUnavailableResponse, resolveAuthorizedStudentId } from "@/lib/firebase/auth-guard";
import { getTodayExamState } from "@/lib/scheduling/exam-lifecycle";
import { resolveAuthoritativeExamStatus } from "@/lib/scheduling/ist-clock";
import { readMobileExamPreparation } from "@/lib/scheduling/mobile-exam-preparation";
import { getExamPaperMode } from "@/lib/scheduling/training-blueprint";
import { getAdminDb } from "@/lib/firebase/admin";
import type { ExamAttemptRecord } from "@/types/domain";

export async function GET(req: NextRequest) {
  try {
    return await readTodayExam(req);
  } catch (error) {
    const unavailable = firestoreUnavailableResponse(error);
    if (unavailable) return unavailable;
    throw error;
  }
}

async function readTodayExam(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student", "guardian"]);
  if ("error" in auth) return auth.error;

  const studentId = await resolveAuthorizedStudentId(
    auth.user,
    req.nextUrl.searchParams.get("studentId")
  );
  if (!studentId) {
    return NextResponse.json({ error: "Unauthorized student scope." }, { status: 403 });
  }

  const omrView = req.nextUrl.searchParams.get("view") === "omr";
  const attemptId = req.nextUrl.searchParams.get("attemptId");
  if (omrView && attemptId) {
    if (!/^(?!__.*__$)[\w-]{1,150}$/.test(attemptId)) return NextResponse.json({ error: "Exam attempt not found." }, { status: 404 });
    const snapshot = await getAdminDb().collection("examAttempts").doc(attemptId).get();
    const attempt = snapshot.data() as ExamAttemptRecord | undefined;
    if (attempt?.studentId !== studentId) return NextResponse.json({ error: "Exam attempt not found." }, { status: 404 });
    const timing = resolveAuthoritativeExamStatus({ currentStatus: attempt.status, startedAt: attempt.startedAt, mainDeadline: attempt.mainDeadline, finalDeadline: attempt.finalDeadline });
    return NextResponse.json({ attempt: { ...attempt, id: snapshot.id, status: timing.status } });
  }

  const state = await getTodayExamState(studentId, { includePendingUploads: omrView });
  const preparation = state.exam || state.attempt ? null : await readMobileExamPreparation(state.dateKey);

  const canViewPaper =
    state.attempt?.status === "in_progress" || state.attempt?.status === "grace_period";

  const timing = state.attempt
    ? resolveAuthoritativeExamStatus({
        currentStatus: state.attempt.status,
        startedAt: state.attempt.startedAt,
        mainDeadline: state.attempt.mainDeadline,
        finalDeadline: state.attempt.finalDeadline,
      })
    : null;

  return NextResponse.json({
    dateKey: state.dateKey,
    weekKey: state.weekKey,
    skipEligibility: state.skipEligibility,
    preparationStatus: preparation?.status,
    trainingGaps: preparation?.trainingGaps,
    freshPaperPending: state.freshPaperPending,
    attempt: state.attempt,
    timing,
    examMeta: state.exam
      ? {
          id: state.exam.id,
          assignedDate: state.exam.assignedDate,
          blueprintVersion: state.exam.blueprintVersion,
          bookletCode: state.exam.bookletCode,
          paperMode: getExamPaperMode(state.exam),
          reusedQuestionCount: state.exam.reusedQuestionCount ?? 0,
          omrTemplateVersion: state.exam.omrTemplateVersion,
          totalQuestions: state.exam.totalQuestions,
          totalMarks: state.exam.totalMarks,
          mainDurationMinutes: state.exam.mainDurationMinutes,
          graceDurationMinutes: state.exam.graceDurationMinutes,
          isReserve: Boolean(state.exam.isReserve),
        }
      : null,
    // Strictly send sanitized question paper ONLY when exam is actively running
    questions: canViewPaper && state.exam ? state.exam.questions : null,
  });
}
