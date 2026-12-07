import { getAdminDb } from "@/lib/firebase/admin";
import { addDaysToDateKey, getISTParts } from "@/lib/scheduling/ist-clock";
import type { GoalRecord, ScoreBreakdown } from "@/types/domain";

export interface StreakState {
  studentId: string;
  currentStreak: number;
  longestStreak: number;
  lastActiveDateKey: string | null;
  updatedAt: string;
}

export function computeNextStreak(params: {
  previous: Pick<StreakState, "currentStreak" | "longestStreak" | "lastActiveDateKey"> | null;
  activeDateKey: string;
}): { currentStreak: number; longestStreak: number; lastActiveDateKey: string } {
  const prev = params.previous;
  if (!prev || !prev.lastActiveDateKey) {
    return { currentStreak: 1, longestStreak: 1, lastActiveDateKey: params.activeDateKey };
  }
  if (prev.lastActiveDateKey === params.activeDateKey) {
    return {
      currentStreak: Math.max(1, prev.currentStreak),
      longestStreak: Math.max(1, prev.longestStreak, prev.currentStreak),
      lastActiveDateKey: params.activeDateKey,
    };
  }
  const yesterdayKey = addDaysToDateKey(params.activeDateKey, -1);
  const currentStreak =
    prev.lastActiveDateKey === yesterdayKey ? prev.currentStreak + 1 : 1;
  return {
    currentStreak,
    longestStreak: Math.max(prev.longestStreak, currentStreak),
    lastActiveDateKey: params.activeDateKey,
  };
}

export function evaluateAchievementIds(params: {
  alreadyUnlocked: Set<string>;
  currentStreak: number;
  masteredMistakesCount: number;
  completedExamsCount: number;
  completedQuizzesCount: number;
  examBreakdown?: ScoreBreakdown;
  isSundayExam?: boolean;
  isPersonalBest?: boolean;
  quizSummary?: {
    totalQuestions: number;
    accuracyPercent: number;
    subject?: string;
  };
}): string[] {
  const newlyUnlocked: string[] = [];
  const grant = (id: string, condition: boolean) => {
    if (condition && !params.alreadyUnlocked.has(id)) {
      newlyUnlocked.push(id);
    }
  };

  grant("first_steps", params.completedQuizzesCount >= 1 || params.completedExamsCount >= 1);
  grant("first_full_exam", params.completedExamsCount >= 1);
  grant("sunday_warrior", Boolean(params.examBreakdown && params.isSundayExam));
  grant("seven_day_learner", params.currentStreak >= 7);
  grant("mistake_crusher", params.masteredMistakesCount >= 10);
  grant("personal_best", Boolean(params.isPersonalBest));

  if (params.examBreakdown) {
    const b = params.examBreakdown;
    const bioMarks = b.bySubject.Botany.marks + b.bySubject.Zoology.marks;
    grant("physics_explorer", b.bySubject.Physics.accuracyPercent >= 75);
    grant("chemistry_master", b.bySubject.Chemistry.accuracyPercent >= 80);
    grant("biology_specialist", bioMarks >= 300);
    grant("accuracy_champion", b.accuracyAmongAttempted >= 90);
    grant("club_500", b.totalScore >= 500);
    grant("club_600", b.totalScore >= 600);
    grant("club_650", b.totalScore >= 650);
    grant("club_700", b.totalScore >= 700);
  }

  if (params.quizSummary && params.quizSummary.totalQuestions >= 20) {
    grant("accuracy_champion", params.quizSummary.accuracyPercent >= 90);
    if (params.quizSummary.subject === "Physics") {
      grant("physics_explorer", params.quizSummary.accuracyPercent >= 75);
    }
    if (params.quizSummary.subject === "Chemistry") {
      grant("chemistry_master", params.quizSummary.accuracyPercent >= 80);
    }
  }

  return newlyUnlocked;
}

export async function syncStudentProgress(params: {
  studentId: string;
  examBreakdown?: ScoreBreakdown;
  isSundayExam?: boolean;
  isPersonalBest?: boolean;
  quizSummary?: { totalQuestions: number; accuracyPercent: number; subject?: string };
}) {
  const db = getAdminDb();
  const ist = getISTParts();
  const now = new Date().toISOString();

  const [
    streakSnap,
    userAchSnap,
    examCount,
    firstQuiz,
    masteredSnap,
    goalsSnap,
    todayStatsSnap,
    weekStatsSnap,
    revisionCount,
  ] = await Promise.all([
    db.collection("streaks").doc(params.studentId).get(),
    db.collection("userAchievements").where("studentId", "==", params.studentId).get(),
    db
      .collection("examAttempts")
      .where("studentId", "==", params.studentId)
      .where("status", "==", "completed")
      .count().get(),
    db
      .collection("quizAttempts")
      .where("studentId", "==", params.studentId)
      .where("status", "==", "completed")
      .limit(1).select().get(),
    db
      .collection("mistakeRecords")
      .where("studentId", "==", params.studentId)
      .where("status", "==", "mastered")
      .limit(10).select().get(),
    db.collection("goals").where("studentId", "==", params.studentId).get(),
    db.collection("dailyStats").doc(`${params.studentId}_${ist.dateKey}`).get(),
    db.collection("dailyStats").where("studentId", "==", params.studentId)
      .orderBy("dateKey", "desc").limit(7).select("questionsAnswered", "correctAnswers").get(),
    db
      .collection("revisionTasks")
      .where("studentId", "==", params.studentId)
      .where("status", "==", "completed")
      .count().get(),
  ]);

  const prevStreak = streakSnap.exists ? (streakSnap.data() as StreakState) : null;
  const nextStreak = computeNextStreak({
    previous: prevStreak,
    activeDateKey: ist.dateKey,
  });

  const batch = db.batch();
  batch.set(db.collection("streaks").doc(params.studentId), {
    studentId: params.studentId,
    ...nextStreak,
    updatedAt: now,
  });

  const alreadyUnlocked = new Set<string>(
    userAchSnap.docs.map((d) => (d.data() as { achievementId: string }).achievementId)
  );
  const newBadges = evaluateAchievementIds({
    alreadyUnlocked,
    currentStreak: nextStreak.currentStreak,
    masteredMistakesCount: masteredSnap.size,
    completedExamsCount: examCount.data().count,
    completedQuizzesCount: firstQuiz.size,
    examBreakdown: params.examBreakdown,
    isSundayExam: params.isSundayExam,
    isPersonalBest: params.isPersonalBest,
    quizSummary: params.quizSummary,
  });

  for (const badgeId of newBadges) {
    const docId = `${params.studentId}_${badgeId}`;
    batch.set(db.collection("userAchievements").doc(docId), {
      id: docId,
      studentId: params.studentId,
      achievementId: badgeId,
      unlockedAt: now,
    });
  }

  // Update goals automatically from real completed activity
  const todayStats = todayStatsSnap.exists
    ? (todayStatsSnap.data() as {
        questionsAnswered?: number;
        correctAnswers?: number;
        studySecondsObserved?: number;
        examScore?: number;
      })
    : {};

  const latestCompletedScore = params.examBreakdown?.totalScore ?? todayStats.examScore ?? 0;
  const recentWeekStats = weekStatsSnap.docs;
  const weekQuestions = recentWeekStats.reduce(
    (acc, d) => acc + ((d.data() as { questionsAnswered?: number }).questionsAnswered || 0),
    0
  );
  const weekCorrect = recentWeekStats.reduce(
    (acc, d) => acc + ((d.data() as { correctAnswers?: number }).correctAnswers || 0),
    0
  );
  const weeklyAccuracy =
    weekQuestions > 0 ? Math.round((weekCorrect / weekQuestions) * 1000) / 10 : 0;

  for (const gDoc of goalsSnap.docs) {
    const goal = gDoc.data() as GoalRecord;
    let nextValue = goal.currentValue;
    switch (goal.metric) {
      case "daily_questions":
        nextValue = todayStats.questionsAnswered || 0;
        break;
      case "daily_study_minutes":
        nextValue = Math.round((todayStats.studySecondsObserved || 0) / 60);
        break;
      case "target_score":
        nextValue = Math.max(goal.currentValue || 0, latestCompletedScore);
        break;
      case "weekly_revisions":
        nextValue = revisionCount.data().count;
        break;
      case "accuracy_percent":
        nextValue = weeklyAccuracy;
        break;
      case "exam_completion":
        nextValue = examCount.data().count;
        break;
    }
    batch.update(gDoc.ref, { currentValue: nextValue, updatedAt: now });
  }

  await batch.commit();
  return { streak: nextStreak, newBadges };
}
