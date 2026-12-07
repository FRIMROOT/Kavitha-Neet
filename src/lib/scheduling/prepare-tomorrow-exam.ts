import { getAdminDb } from "@/lib/firebase/admin";
import { playablePublishedPapers, readQuestionExposure, unusedQuestions } from "@/lib/questions/question-exposure";
import { assembleFullNeetExam } from "@/lib/scheduling/exam-assembler";
import { addDaysToDateKey, getISTParts } from "@/lib/scheduling/ist-clock";
import { TRAINING_BLUEPRINT_VERSION, TRAINING_LEVELS, TRAINING_QUOTAS } from "@/lib/scheduling/training-blueprint";
import type { ExamRecord, ProtectedAnswerKey, SubjectName } from "@/types/domain";

export async function prepareTomorrowExam(now = new Date()) {
  return prepareExamForDate(addDaysToDateKey(getISTParts(now).dateKey, 1));
}

export async function prepareExamForDate(assignedDate: string) {
  const db = getAdminDb();
  const runId = `daily_exam_preparation_${assignedDate}`;
  const run = db.collection("automationRuns").doc(runId);
  const startedAt = new Date().toISOString();
  const record = async <T extends Record<string, unknown>>(summary: T) => {
    const report = { id: runId, jobType: "daily_exam_preparation", assignedDate, startedAt,
      finishedAt: new Date().toISOString(), ...summary };
    await run.set(report);
    return report;
  };

  try {
    const papers = db.collection("exams").where("status", "==", "published");
    const scheduled = await papers.where("assignedDate", "==", assignedDate).get();
    let paper = playablePublishedPapers(scheduled.docs.map((doc) => ({ ...doc.data(), id: doc.id }) as ExamRecord))
      .find((candidate) => !candidate.isReserve && candidate.paperMode !== "revision");
    let assembled = false;
    if (!paper) {
      const result = await assembleFullNeetExam({ assignedDate });
      if (result.status !== "published") return record({ ...result, assembled: false });
      const snap = await db.collection("exams").doc(result.examId).get();
      paper = snap.data() as ExamRecord | undefined;
      assembled = true;
    }

    if (!paper || paper.status !== "published" || paper.isReserve || paper.assignedDate !== assignedDate) {
      throw new Error("Tomorrow's paper could not be read after assembly.");
    }
    const [quizzes, attempts, published, keyDoc] = await Promise.all([
      db.collection("quizAttempts").select("questionIds", "questionHistory").get(),
      db.collection("examAttempts").select("examId", "status", "startedAt", "assignedQuestionIds").get(),
      papers.select("assignedDate", "status", "isReserve", "supersedesExamId", "questions", "paperMode").get(),
      db.collection("examAnswerKeys").doc(paper.id).get(),
    ]);
    const exposure = await readQuestionExposure(db, quizzes.docs.map((doc) => doc.data()), attempts.docs.map((doc) => doc.data()));
    const previous = playablePublishedPapers(published.docs.map((doc) => ({ ...doc.data(), id: doc.id }) as ExamRecord));
    for (const other of previous) {
      if (other.id !== paper.id && other.paperMode !== "revision") other.questions.forEach((question) => exposure.add(question));
    }

    const keys = keyDoc.data()?.keys as Record<string, ProtectedAnswerKey> | undefined;
    const verifiedKeys = paper.questions.filter((question) => {
      const key = keys?.[question.id];
      return key?.questionId === question.id && key.questionVersion === question.version && [1, 2, 3, 4].includes(key.correctOption);
    }).length;
    const repeatCount = paper.questions.length - unusedQuestions(paper.questions, exposure).length;
    const tracks = Object.keys(TRAINING_QUOTAS) as SubjectName[];
    const questions = paper.questions;
    const levelsMatch = tracks.every((subject) => TRAINING_LEVELS.every((level) =>
      questions.filter((q) => q.subject === subject && q.estimatedTrainingLevel === level).length === TRAINING_QUOTAS[subject][level]));
    const sound = paper.blueprintVersion === TRAINING_BLUEPRINT_VERSION && levelsMatch &&
      questions.length === 180 && paper.totalQuestions === 180 && paper.totalMarks === 720 &&
      paper.mainDurationMinutes === 120 && paper.graceDurationMinutes === 30 &&
      new Set(questions.map((question) => question.questionNumber)).size === 180 &&
      questions.every((question) => question.questionNumber >= 1 && question.questionNumber <= 180 &&
        question.options.length === 4 && !("correctOption" in question) && !("explanation" in question));

    return record({ status: sound && verifiedKeys === 180 && repeatCount === 0 ? "ready" : "invalid_paper",
      examId: paper.id, bookletCode: paper.bookletCode, assembled, verifiedKeys, repeatCount });
  } catch (error) {
    await record({ status: "failed", error: error instanceof Error ? error.message.slice(0, 240) : "Preparation failed." });
    throw error;
  }
}
