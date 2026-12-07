import { buildDailyStudyPlan } from "@/lib/ai/learning/quiz-and-teacher";
import { getAdminDb } from "@/lib/firebase/admin";
import { isEmailAuthorized } from "@/lib/firebase/auth-guard";
import { readReservedQuestionExposure, readStudentQuestionExposure, unusedQuestions } from "@/lib/questions/question-exposure";
import { chooseAdaptiveTrainingLevel, type PracticeOutcome } from "@/lib/scoring/adaptive-practice";
import type { SanitizedQuestion } from "@/types/domain";

export async function prepareDailyLearning(dateKey: string) {
  const db = getAdminDb();
  const roster = await db.collection("users").where("role", "==", "student").get();
  let preparedQuizzes = 0;
  let preparedPlans = 0;
  let waitingQuizzes = 0;
  for (const student of roster.docs.filter((doc) => isEmailAuthorized(doc.get("email")))) {
    const id = `${student.id}_${dateKey}`;
    const planRef = db.collection("studyPlans").doc(id);
    const quizRef = db.collection("dailyQuizPreviews").doc(id);
    const [plan, quiz] = await db.getAll(planRef, quizRef);
    if (!plan.exists) {
      const scope = (collection: string) => db.collection(collection).where("studentId", "==", student.id);
      const [settings, mastery, due, mistakes] = await Promise.all([
        db.collection("userSettings").doc(student.id).get(), scope("masteryStats").get(),
        scope("revisionTasks").where("status", "==", "pending").get(), scope("mistakeRecords")
          .where("status", "in", ["new_mistake", "needs_revision", "due_for_review"]).limit(30).get(),
      ]);
      const computed = await buildDailyStudyPlan({
        studentId: student.id, dateKey, targetScore: student.get("targetScore") || 650,
        dailyStudyMinutes: settings.get("dailyStudyMinutes") || 360,
        weakChapters: mastery.docs.sort((a, b) => Number(a.get("masteryPercent")) - Number(b.get("masteryPercent")))
          .slice(0, 5).map((doc) => doc.get("chapterName")),
        dueRevisionsCount: due.docs.filter((doc) => String(doc.get("dueAt") ?? "").slice(0, 10) <= dateKey).length,
        dueMistakesCount: mistakes.size, useAI: false,
      });
      preparedPlans += await db.runTransaction(async (tx) => {
        if ((await tx.get(planRef)).exists) return 0;
        tx.create(planRef, computed);
        return 1;
      });
    }

    if (quiz.get("status") === "ready" || Number(quiz.get("retryAt") ?? 0) > Date.now()) continue;
    const [past, seen, reserved] = await Promise.all([
      db.collection("quizAttempts").where("studentId", "==", student.id).where("mode", "==", "daily_quiz").get(),
      readStudentQuestionExposure(db, student.id), readReservedQuestionExposure(db, dateKey),
    ]);
    const relevant = past.docs.filter((doc) => (doc.get("subject") ?? "Mixed") === "Mixed" && !doc.get("chapterId") && !doc.get("topicId"));
    const level = chooseAdaptiveTrainingLevel(relevant.map((doc) => doc.data() as PracticeOutcome));
    const bank = await db.collection("questions").where("validationStatus", "==", "auto_accepted").where("estimatedTrainingLevel", "==", level).get();
    const pool = unusedQuestions(bank.docs.map((doc) => doc.data() as SanitizedQuestion)
      .filter((q) => !seen.has(q, true) && !reserved.has(q) && q.options.length === 4 && !("correctOption" in q) && !("explanation" in q)), seen);
    const counts = new Map<string, number>();
    const chosen: SanitizedQuestion[] = [];
    while (pool.length && chosen.length < 10) {
      pool.sort((a, b) => (counts.get(a.subject) ?? 0) - (counts.get(b.subject) ?? 0) || a.id.localeCompare(b.id));
      const q = pool.shift()!;
      chosen.push(q);
      counts.set(q.subject, (counts.get(q.subject) ?? 0) + 1);
    }
    const ready = chosen.length === 10;
    preparedQuizzes += Number(ready);
    waitingQuizzes += Number(!ready);
    await quizRef.set({ dateKey, studentId: student.id, level, status: ready ? "ready" : "waiting_for_questions",
      questionIds: chosen.map(({ id: questionId }) => questionId), retryAt: ready ? null : Date.now() + 6 * 60 * 60_000 });
  }
  return { preparedQuizzes, preparedPlans, waitingQuizzes };
}
