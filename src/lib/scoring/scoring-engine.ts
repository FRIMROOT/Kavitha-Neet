import { APP_CONFIG } from "@/config/app-config";
import type {
  DifficultyLevel,
  DifficultyScoreSummary,
  ExamPaperQuestion,
  OMRBubbleAnswer,
  ProtectedAnswerKey,
  ScoreBreakdown,
  SubjectName,
  SubjectScoreSummary,
} from "@/types/domain";

export const SCORING_VERSION = "neet_v1";

export interface QuestionScoringOutcome {
  questionNumber: number;
  questionId: string;
  subject: SubjectName;
  chapterId: string;
  chapterName: string;
  difficulty: DifficultyLevel;
  selectedOptions: number[];
  correctOption: 1 | 2 | 3 | 4;
  outcome: "correct" | "incorrect" | "unanswered" | "multiple_marked";
  marksDelta: number;
}

export function scoreExamDeterministic(params: {
  questions: ExamPaperQuestion[];
  answerKeys: Map<string, ProtectedAnswerKey>;
  responses: OMRBubbleAnswer[];
  gradedAt?: string;
}): {
  breakdown: ScoreBreakdown;
  outcomes: QuestionScoringOutcome[];
} {
  const responseMap = new Map<number, OMRBubbleAnswer>();
  for (const r of params.responses) {
    responseMap.set(r.questionNumber, r);
  }

  const subjects: SubjectName[] = ["Physics", "Chemistry", "Botany", "Zoology"];
  const bySubject = {} as Record<SubjectName, SubjectScoreSummary>;
  for (const s of subjects) {
    bySubject[s] = {
      subject: s,
      totalQuestions: 0,
      attempted: 0,
      correct: 0,
      incorrect: 0,
      unanswered: 0,
      multipleMarked: 0,
      marks: 0,
      maxMarks: 0,
      accuracyPercent: 0,
    };
  }

  const difficulties: DifficultyLevel[] = ["easy", "medium", "hard"];
  const byDifficulty = {} as Record<DifficultyLevel, DifficultyScoreSummary>;
  for (const d of difficulties) {
    byDifficulty[d] = {
      difficulty: d,
      total: 0,
      correct: 0,
      incorrect: 0,
      unanswered: 0,
      accuracyPercent: 0,
    };
  }

  const chapterMap = new Map<
    string,
    { chapterId: string; chapterName: string; subject: SubjectName; correct: number; total: number }
  >();

  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  let multipleMarkedCount = 0;
  const outcomes: QuestionScoringOutcome[] = [];

  for (const q of params.questions) {
    const key = params.answerKeys.get(q.id);
    if (!key) {
      throw new Error(`Missing answer key for question ${q.id} (Q${q.questionNumber})`);
    }

    const resp = responseMap.get(q.questionNumber);
    const selected = resp?.selectedOptions ?? [];
    const subjStat = bySubject[q.subject];
    const diffStat = byDifficulty[q.difficulty];

    subjStat.totalQuestions += 1;
    subjStat.maxMarks += APP_CONFIG.exam.marksCorrect;
    diffStat.total += 1;

    const chEntry = chapterMap.get(q.chapterId) ?? {
      chapterId: q.chapterId,
      chapterName: q.chapterName,
      subject: q.subject,
      correct: 0,
      total: 0,
    };
    chEntry.total += 1;

    let outcome: QuestionScoringOutcome["outcome"];
    let marksDelta = 0;

    if (resp?.status === "multiple_marked" || selected.length > 1) {
      outcome = "multiple_marked";
      marksDelta = APP_CONFIG.exam.marksIncorrect;
      multipleMarkedCount += 1;
      incorrectCount += 1;
      subjStat.attempted += 1;
      subjStat.incorrect += 1;
      subjStat.multipleMarked += 1;
      diffStat.incorrect += 1;
    } else if (selected.length === 0 || resp?.status === "unanswered") {
      outcome = "unanswered";
      marksDelta = APP_CONFIG.exam.marksUnanswered;
      unansweredCount += 1;
      subjStat.unanswered += 1;
      diffStat.unanswered += 1;
    } else if (selected[0] === key.correctOption) {
      outcome = "correct";
      marksDelta = APP_CONFIG.exam.marksCorrect;
      correctCount += 1;
      subjStat.attempted += 1;
      subjStat.correct += 1;
      diffStat.correct += 1;
      chEntry.correct += 1;
    } else {
      outcome = "incorrect";
      marksDelta = APP_CONFIG.exam.marksIncorrect;
      incorrectCount += 1;
      subjStat.attempted += 1;
      subjStat.incorrect += 1;
      diffStat.incorrect += 1;
    }

    subjStat.marks += marksDelta;
    chapterMap.set(q.chapterId, chEntry);

    outcomes.push({
      questionNumber: q.questionNumber,
      questionId: q.id,
      subject: q.subject,
      chapterId: q.chapterId,
      chapterName: q.chapterName,
      difficulty: q.difficulty,
      selectedOptions: selected,
      correctOption: key.correctOption,
      outcome,
      marksDelta,
    });
  }

  for (const s of subjects) {
    const st = bySubject[s];
    st.accuracyPercent = st.attempted > 0 ? Math.round((st.correct / st.attempted) * 1000) / 10 : 0;
  }

  for (const d of difficulties) {
    const df = byDifficulty[d];
    const attempted = df.correct + df.incorrect;
    df.accuracyPercent = attempted > 0 ? Math.round((df.correct / attempted) * 1000) / 10 : 0;
  }

  const totalQuestions = params.questions.length;
  const maxScore = totalQuestions * APP_CONFIG.exam.marksCorrect;
  const totalScore =
    correctCount * APP_CONFIG.exam.marksCorrect + incorrectCount * APP_CONFIG.exam.marksIncorrect;
  const attemptedTotal = correctCount + incorrectCount;

  const weakChapters = Array.from(chapterMap.values())
    .map((c) => ({
      ...c,
      accuracyPercent: c.total > 0 ? Math.round((c.correct / c.total) * 1000) / 10 : 0,
    }))
    .filter((c) => c.accuracyPercent < 60)
    .sort((a, b) => a.accuracyPercent - b.accuracyPercent)
    .slice(0, 8);

  const breakdown: ScoreBreakdown = {
    totalScore,
    maxScore,
    percentage: maxScore > 0 ? Math.round((totalScore / maxScore) * 1000) / 10 : 0,
    correctCount,
    incorrectCount,
    unansweredCount,
    multipleMarkedCount,
    marksLostToNegative: incorrectCount * Math.abs(APP_CONFIG.exam.marksIncorrect),
    attemptPercentage: totalQuestions > 0 ? Math.round((attemptedTotal / totalQuestions) * 1000) / 10 : 0,
    accuracyAmongAttempted:
      attemptedTotal > 0 ? Math.round((correctCount / attemptedTotal) * 1000) / 10 : 0,
    overallCorrectnessPercent:
      totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 1000) / 10 : 0,
    bySubject,
    byDifficulty,
    weakChapters,
    gradedAt: params.gradedAt ?? new Date().toISOString(),
    scoringVersion: SCORING_VERSION,
  };

  return { breakdown, outcomes };
}

export function scorePracticeAnswers(
  items: Array<{ selectedOption: number | null; correctOption: 1 | 2 | 3 | 4 }>
): {
  correct: number;
  incorrect: number;
  unanswered: number;
  marks: number;
  maxMarks: number;
  accuracyPercent: number;
} {
  let correct = 0;
  let incorrect = 0;
  let unanswered = 0;

  for (const item of items) {
    if (item.selectedOption === null || item.selectedOption === 0) {
      unanswered += 1;
    } else if (item.selectedOption === item.correctOption) {
      correct += 1;
    } else {
      incorrect += 1;
    }
  }

  const attempted = correct + incorrect;
  return {
    correct,
    incorrect,
    unanswered,
    marks: correct * 4 - incorrect,
    maxMarks: items.length * 4,
    accuracyPercent: attempted > 0 ? Math.round((correct / attempted) * 1000) / 10 : 0,
  };
}
