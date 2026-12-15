import { NextRequest, NextResponse } from "next/server";
import { getChapterById } from "@/config/syllabus";
import { getAdminDb } from "@/lib/firebase/admin";
import { authenticateRequest, firestoreUnavailableResponse } from "@/lib/firebase/auth-guard";
import { getISTParts } from "@/lib/scheduling/ist-clock";
import { buildDailyAnswerReport, countQuiz, dailyAnswerWindow, TEST_SUBJECTS, type AnswerCounts, type SavedQuizAttempt } from "@/lib/student/attempt-history";
import type { ExamAttemptRecord, SubjectName } from "@/types/domain";

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req, ["student"]);
    if ("error" in auth) return auth.error;
    const db = getAdminDb();
    const owned = (collection: string) => db.collection(collection).where("studentId", "==", auth.user.uid);
    const [quizSnap, examSnap, masterySnap] = await Promise.all([
      owned("quizAttempts").where("status", "==", "completed").select("status", "startedAt", "completedAt", "summary", "bySubject", "answers", "questionHistory", "subject").get(),
      owned("examAttempts").where("status", "==", "completed").select("status", "assignedDate", "scoreBreakdown", "paperMode").get(),
      owned("masteryStats").select("chapterName", "subject", "totalAttempted", "masteryPercent").get(),
    ]);
    const quizzes = quizSnap.docs.map((doc) => ({ ...doc.data(), id: doc.id }) as SavedQuizAttempt);
    const exams = examSnap.docs.map((doc) => ({ ...doc.data(), id: doc.id }) as ExamAttemptRecord);
    const daily = buildDailyAnswerReport(quizzes, exams);
    const today = getISTParts().dateKey;
    const totals = Object.fromEntries(TEST_SUBJECTS.map((subject) => [subject, { correct: 0, incorrect: 0, unanswered: 0 }])) as Record<SubjectName, AnswerCounts>;
    function accumulate(rows: Partial<Record<SubjectName, AnswerCounts>>) {
      for (const subject of TEST_SUBJECTS) {
        const row = rows[subject];
        if (!row) continue;
        totals[subject].correct += row.correct;
        totals[subject].incorrect += row.incorrect;
        totals[subject].unanswered += row.unanswered;
      }
    }

    const legacyMixed: SavedQuizAttempt[] = [];
    for (const quiz of quizzes) {
      const counts = countQuiz(quiz);
      if (!counts) continue;
      if (quiz.bySubject) accumulate(quiz.bySubject);
      else if (quiz.subject && quiz.subject !== "Mixed") accumulate({ [quiz.subject]: counts });
      else legacyMixed.push(quiz);
    }
    // Older mixed quizzes saved chapter IDs and selections. Only use their breakdown if it reconciles to the saved score.
    const ids = [...new Set(legacyMixed.flatMap((quiz) => (quiz.answers ?? []).filter((item) => item.selectedOption).map((item) => item.questionId)))];
    const keys = new Map<string, number>();
    for (let i = 0; i < ids.length; i += 100) {
      const docs = await db.getAll(...ids.slice(i, i + 100).map((id) => db.collection("questionAnswerKeys").doc(id)), { fieldMask: ["correctOption"] });
      for (const doc of docs) if (doc.exists) keys.set(doc.id, doc.get("correctOption"));
    }
    let unclassifiedQuizzes = 0;
    for (const quiz of legacyMixed) {
      const chapters = new Map(quiz.questionHistory?.map((item) => [item.id, item.chapterId]));
      const bySubject: Partial<Record<SubjectName, AnswerCounts>> = {};
      const saved = countQuiz(quiz)!;
      let correct = 0, incorrect = 0, unanswered = 0;
      for (const answer of quiz.answers ?? []) {
        const chapterId = chapters.get(answer.questionId);
        const subject = chapterId ? getChapterById(chapterId)?.subject : null;
        const key = keys.get(answer.questionId);
        if (!subject || (answer.selectedOption && !key)) continue;
        const counts = bySubject[subject] ??= { correct: 0, incorrect: 0, unanswered: 0 };
        if (!answer.selectedOption) { counts.unanswered++; unanswered++; }
        else if (answer.selectedOption === key) { counts.correct++; correct++; }
        else { counts.incorrect++; incorrect++; }
      }
      if (correct === saved.correct && incorrect === saved.incorrect && unanswered === saved.unanswered) accumulate(bySubject);
      else unclassifiedQuizzes++;
    }
    for (const exam of exams) accumulate(exam.scoreBreakdown?.bySubject ?? {});
    const subjects = TEST_SUBJECTS.map((subject) => {
      const counts = totals[subject];
      const attempted = counts.correct + counts.incorrect;
      return { subject, ...counts, attempted, accuracy: attempted ? counts.correct / attempted * 100 : null };
    });
    const mocks = exams.filter((exam) => exam.scoreBreakdown).sort((a, b) => a.assignedDate.localeCompare(b.assignedDate)).slice(-14)
      .map(({ assignedDate: date, scoreBreakdown: score, paperMode }) => ({ date, score: score!.totalScore, paperMode: paperMode ?? null }));
    const weakChapters = masterySnap.docs.map((doc) => doc.data() as { chapterName: string; subject: SubjectName; totalAttempted: number; masteryPercent: number })
      .filter((row) => row.totalAttempted > 0).sort((a, b) => a.masteryPercent - b.masteryPercent).slice(0, 6);
    return NextResponse.json({ days: dailyAnswerWindow(daily, today, 35), subjects, mocks, unclassifiedQuizzes, weakChapters });
  } catch (error) {
    const unavailable = firestoreUnavailableResponse(error);
    if (unavailable) return unavailable;
    throw error;
  }
}
