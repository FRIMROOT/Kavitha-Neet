import type { scorePracticeAnswers } from "@/lib/scoring/scoring-engine";
import { addDaysToDateKey, getISTParts, resolveAuthoritativeExamStatus } from "@/lib/scheduling/ist-clock";
import type { ExamAttemptRecord, SubjectName } from "@/types/domain";

export const TEST_SUBJECTS: SubjectName[] = ["Physics", "Chemistry", "Botany", "Zoology"];
export const QUIZ_LABELS: Record<string, string> = {
  daily_quiz: "Daily Quiz", quick_test: "Quick Test", subject_test: "Subject Test", chapter_test: "Chapter Test",
  pyq_practice: "PYQ Practice", weak_topics: "Weak Topics", mistakes: "Mistake Review",
};

export interface AnswerCounts { correct: number; incorrect: number; unanswered: number }

export interface SavedQuizAttempt {
  id: string;
  studentId: string;
  mode: string;
  subject?: SubjectName | "Mixed";
  status: string;
  startedAt?: string;
  completedAt?: string | null;
  questionIds?: string[];
  questionHistory?: Array<{ id: string; chapterId: string; stem?: string }>;
  answers?: Array<{ questionId: string; selectedOption: number | null }>;
  summary?: ReturnType<typeof scorePracticeAnswers>;
  bySubject?: Partial<Record<SubjectName, AnswerCounts>>;
  xpAwarded?: number;
}

export interface AttemptHistoryRow {
  id: string;
  label: string;
  date: string;
  status: string;
  counts: AnswerCounts | null;
  score: number | null;
  maxScore: number | null;
}

export interface DailyAnswerReport extends AnswerCounts {
  dateKey: string;
  questionsAnswered: number;
  quizAnswered: number;
  examAnswered: number;
}

export function dateKeyForTimestamp(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? getISTParts(date).dateKey : null;
}

export function countQuiz(quiz: SavedQuizAttempt): AnswerCounts | null {
  const summary = quiz.status === "completed" ? quiz.summary : null;
  return summary ? { correct: summary.correct, incorrect: summary.incorrect, unanswered: summary.unanswered } : null;
}

export function countExam(exam: ExamAttemptRecord): AnswerCounts | null {
  const score = exam.status === "completed" ? exam.scoreBreakdown : null;
  return score ? { correct: score.correctCount, incorrect: score.incorrectCount, unanswered: score.unansweredCount } : null;
}

export function quizHistoryRow(quiz: SavedQuizAttempt): AttemptHistoryRow {
  const counts = countQuiz(quiz);
  return {
    id: quiz.id, label: QUIZ_LABELS[quiz.mode] ?? "Practice Test",
    date: dateKeyForTimestamp(quiz.startedAt) ?? dateKeyForTimestamp(quiz.completedAt) ?? "",
    status: quiz.status === "in_progress" ? "not_submitted" : quiz.status,
    counts, score: counts ? quiz.summary!.marks : null, maxScore: counts ? quiz.summary!.maxMarks : null,
  };
}

export function examHistoryRow(exam: ExamAttemptRecord, now = new Date()): AttemptHistoryRow {
  const counts = countExam(exam);
  const label = exam.paperMode === "revision" ? "Revision mock" : exam.paperMode === "fresh_benchmark" ? "Fresh benchmark" : "Full NEET mock";
  const timing = resolveAuthoritativeExamStatus({ currentStatus: exam.status, startedAt: exam.startedAt,
    mainDeadline: exam.mainDeadline, finalDeadline: exam.finalDeadline, now });
  return {
    id: exam.id, label, date: exam.assignedDate, status: timing.status,
    counts, score: counts ? exam.scoreBreakdown!.totalScore : null, maxScore: counts ? exam.scoreBreakdown!.maxScore : null,
  };
}

export function buildDailyAnswerReport(quizzes: SavedQuizAttempt[], exams: ExamAttemptRecord[]) {
  const days = new Map<string, DailyAnswerReport>();
  function add(dateKey: string | null, counts: AnswerCounts | null, type: "quizAnswered" | "examAnswered") {
    if (!dateKey || !counts) return;
    const day = days.get(dateKey) ?? { dateKey, correct: 0, incorrect: 0, unanswered: 0, questionsAnswered: 0, quizAnswered: 0, examAnswered: 0 };
    day.correct += counts.correct;
    day.incorrect += counts.incorrect;
    day.unanswered += counts.unanswered;
    day[type] += counts.correct + counts.incorrect;
    day.questionsAnswered = day.correct + day.incorrect;
    days.set(dateKey, day);
  }
  for (const quiz of quizzes) add(dateKeyForTimestamp(quiz.completedAt) ?? dateKeyForTimestamp(quiz.startedAt), countQuiz(quiz), "quizAnswered");
  for (const exam of exams) add(exam.assignedDate, countExam(exam), "examAnswered");
  return days;
}

export function dailyAnswerWindow(days: Map<string, DailyAnswerReport>, end: string, length: number) {
  return Array.from({ length }, (_, i) => {
    const dateKey = addDaysToDateKey(end, i + 1 - length);
    return days.get(dateKey) ?? { dateKey, correct: 0, incorrect: 0, unanswered: 0, questionsAnswered: 0, quizAnswered: 0, examAnswered: 0 };
  });
}
