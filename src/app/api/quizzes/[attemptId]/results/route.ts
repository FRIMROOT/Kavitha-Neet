import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { authenticateRequest, firestoreUnavailableResponse } from "@/lib/firebase/auth-guard";
import { quizHistoryRow, type SavedQuizAttempt } from "@/lib/student/attempt-history";
import type { ProtectedAnswerKey, SanitizedQuestion } from "@/types/domain";

export async function GET(req: NextRequest, context: { params: Promise<{ attemptId: string }> }) {
  try {
    const auth = await authenticateRequest(req, ["student"]);
    if ("error" in auth) return auth.error;
    const { attemptId } = await context.params;
    if (!/^(?!__.*__$)[\w-]{1,150}$/.test(attemptId)) return NextResponse.json({ error: "Quiz result not found." }, { status: 404 });
    const db = getAdminDb();
    const quiz = (await db.collection("quizAttempts").doc(attemptId).get()).data() as SavedQuizAttempt | undefined;
    if (quiz?.studentId !== auth.user.uid || quiz.status !== "completed" || !quiz.summary || !quiz.answers) {
      return NextResponse.json({ error: "Completed quiz result not found." }, { status: 404 });
    }
    const answers = new Map(quiz.answers.map((answer) => [answer.questionId, answer.selectedOption]));
    const ids = [...new Set(quiz.questionIds?.length ? quiz.questionIds : answers.keys())];
    type ReviewKey = Pick<ProtectedAnswerKey, "questionVersion" | "correctOption" | "explanation">;
    const savedKeys = ((await db.collection("quizGrading").doc(attemptId).get()).data() as { keys: Record<string, ReviewKey> } | undefined)?.keys;
    const snapshots = ids.length ? await db.getAll(...ids.map((id) => db.collection("questions").doc(id)),
      ...(savedKeys ? [] : ids.map((id) => db.collection("questionAnswerKeys").doc(id)))) : [];
    const stems = new Map(quiz.questionHistory?.map((question) => [question.id, question.stem]));
    const review = ids.map((id, index) => {
      const question = snapshots[index]?.data() as SanitizedQuestion | undefined;
      const key = savedKeys?.[id] ?? (snapshots[index + ids.length]?.data() as ReviewKey | undefined);
      const selectedOption = answers.get(id) || null;
      const originalStem = stems.get(id);
      const compatible = question && (!originalStem || originalStem === question.stem) && key?.questionVersion === question.version;
      const graded = compatible || savedKeys?.[id];
      return {
        id, stem: originalStem ?? question?.stem ?? null, question: compatible ? question : null,
        selectedOption, correctOption: graded ? key?.correctOption ?? null : null,
        explanation: graded ? key?.explanation ?? null : null,
        marks: selectedOption === null ? 0 : graded ? (selectedOption === key?.correctOption ? 4 : -1) : null,
      };
    });
    return NextResponse.json({ attempt: quizHistoryRow({ ...quiz, id: attemptId }), review });
  } catch (error) {
    const unavailable = firestoreUnavailableResponse(error);
    if (unavailable) return unavailable;
    throw error;
  }
}
