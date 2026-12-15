import { NextRequest, NextResponse } from "next/server";
import { getExamPaperMode } from "@/lib/scheduling/training-blueprint";
import { authenticateRequest, resolveAuthorizedStudentId } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { buildExplanationCacheKey } from "@/lib/ai/exam/wrong-answer-teacher";
import { scoreExamDeterministic } from "@/lib/scoring/scoring-engine";
import type {
  ExamAttemptRecord,
  ExamRecord,
  ProtectedAnswerKey,
  TeachingLanguage,
  WrongAnswerTeaching,
} from "@/types/domain";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const auth = await authenticateRequest(req, ["student", "guardian"]);
  if ("error" in auth) return auth.error;

  const { attemptId } = await context.params;
  const db = getAdminDb();
  const attSnap = await db.collection("examAttempts").doc(attemptId).get();
  if (!attSnap.exists) {
    return NextResponse.json({ error: "Exam attempt not found." }, { status: 404 });
  }

  const attempt = attSnap.data() as ExamAttemptRecord;
  const authorizedStudentId = await resolveAuthorizedStudentId(auth.user, attempt.studentId);
  if (!authorizedStudentId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Strictly block answer key exposure until attempt is completed!
  if (attempt.status !== "completed" || !attempt.scoreBreakdown) {
    return NextResponse.json(
      { error: "Answer keys and results are locked until OMR evaluation is completed." },
      { status: 403 }
    );
  }

  const [examSnap, keySnap, settingsSnap] = await Promise.all([
    db.collection("exams").doc(attempt.examId).get(),
    db.collection("examAnswerKeys").doc(attempt.examId).get(),
    db.collection("userSettings").doc(attempt.studentId).get(),
  ]);

  const exam = examSnap.data() as ExamRecord | undefined;
  const keys = (keySnap.data() as { keys: Record<string, ProtectedAnswerKey> } | undefined)?.keys;
  if (!exam || !keys || exam.questions.some((question) => !keys[question.id])) {
    return NextResponse.json({ error: "The saved paper or answer key is unavailable." }, { status: 409 });
  }
  const scores = attempt.questionScores ?? Object.fromEntries(scoreExamDeterministic({
    questions: exam.questions, answerKeys: new Map(Object.entries(keys)), responses: attempt.responses ?? [],
    gradedAt: attempt.scoreBreakdown.gradedAt,
  }).outcomes.map(({ questionNumber, outcome, marksDelta }) => [questionNumber, { outcome, marks: marksDelta }]));
  const language =
    (settingsSnap.data() as { teachingLanguage?: TeachingLanguage } | undefined)
      ?.teachingLanguage ?? "en";

  const responseMap = new Map((attempt.responses ?? []).map((r) => [r.questionNumber, r]));

  // Gather cached AI wrong-answer teachings
  const teachings: Record<string, WrongAnswerTeaching> = {};
  const cacheKeysToFetch: string[] = [];
  for (const q of exam.questions) {
    const resp = responseMap.get(q.questionNumber);
    const key = keys[q.id];
    const selectedOpt =
      resp?.selectedOptions.length === 1 ? resp.selectedOptions[0] : null;
    if (key && selectedOpt !== key.correctOption) {
      cacheKeysToFetch.push(buildExplanationCacheKey(q.id, q.version, selectedOpt, language));
    }
  }

  for (let i = 0; i < cacheKeysToFetch.length; i += 30) {
    const slice = cacheKeysToFetch.slice(i, i + 30);
    if (slice.length === 0) continue;
    const refs = slice.map((k) => db.collection("aiExplanations").doc(k));
    const snaps = await db.getAll(...refs);
    for (const s of snaps) {
      if (s.exists) {
        const t = s.data() as WrongAnswerTeaching;
        teachings[t.questionId] = t;
      }
    }
  }

  const reviewItems = exam.questions.map((q) => {
    const resp = responseMap.get(q.questionNumber);
    const key = keys[q.id];
    const selectedOptions = resp?.selectedOptions ?? [];
    const selectedOpt = selectedOptions.length === 1 ? selectedOptions[0] : null;
    const score = scores[q.questionNumber];
    const isCorrect = score.outcome === "correct";
    const teachingCacheKey = buildExplanationCacheKey(q.id, q.version, selectedOpt, language);
    return {
      question: q,
      selectedOptions,
      status: score.outcome,
      marks: score.marks,
      correctOption: key?.correctOption,
      explanation: key?.explanation,
      optionExplanations: key?.optionExplanations,
      ncertReference: key?.ncertReference,
      isCorrect,
      teaching: teachings[q.id] ?? null,
      teachingCacheKey,
    };
  });

  return NextResponse.json({
    attempt,
    examMeta: {
      id: exam.id,
      assignedDate: attempt.assignedDate,
      bookletCode: exam.bookletCode,
      paperMode: getExamPaperMode(exam),
    },
    reviewItems,
  });
}
