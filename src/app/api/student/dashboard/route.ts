import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, firestoreUnavailableResponse, resolveAuthorizedStudentId } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { readRecentDocuments } from "@/lib/firebase/recent-documents";
import { getTodayExamState } from "@/lib/scheduling/exam-lifecycle";
import { buildDailyStudyPlan } from "@/lib/ai/learning/quiz-and-teacher";
import { getISTParts } from "@/lib/scheduling/ist-clock";
import { buildDailyAnswerReport, dailyAnswerWindow, type SavedQuizAttempt } from "@/lib/student/attempt-history";
import { calculateLevelProgress } from "@/lib/xp/xp-engine";
import type {
  ExamAttemptRecord,
  GoalRecord,
  MistakeRecord,
  RevisionTask,
  StudyPlan,
  UserProfile,
  UserSettings,
} from "@/types/domain";

interface MasteryDoc {
  chapterId: string;
  chapterName: string;
  subject: string;
  masteryPercent: number;
  totalAttempted: number;
  totalCorrect: number;
}

export async function GET(req: NextRequest) {
  try {
    return await readDashboard(req);
  } catch (error) {
    const unavailable = firestoreUnavailableResponse(error);
    if (unavailable) return unavailable;
    throw error;
  }
}

async function readDashboard(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student", "guardian"]);
  if ("error" in auth) return auth.error;

  const studentId = await resolveAuthorizedStudentId(
    auth.user,
    req.nextUrl.searchParams.get("studentId")
  );
  if (!studentId) {
    return NextResponse.json({ error: "Unauthorized student scope." }, { status: 403 });
  }

  const db = getAdminDb();
  const ist = getISTParts();

  const [
    userSnap,
    settingsSnap,
    attemptsSnap,
    quizzesSnap,
    masterySnap,
    mistakesSnap,
    revisionsSnap,
    goalsSnap,
    streakSnap,
    studyPlanSnap,
    achievementsSnap,
    dailyStatsDocs,
  ] = await Promise.all([
    studentId === auth.user.uid ? null : db.collection("users").doc(studentId).get(),
    db.collection("userSettings").doc(studentId).get(),
    db.collection("examAttempts").where("studentId", "==", studentId).get(),
    db.collection("quizAttempts").where("studentId", "==", studentId).get(),
    db.collection("masteryStats").where("studentId", "==", studentId).get(),
    db
      .collection("mistakeRecords")
      .where("studentId", "==", studentId)
      .where("status", "in", ["new_mistake", "needs_revision", "due_for_review"])
      .limit(30)
      .get(),
    db
      .collection("revisionTasks")
      .where("studentId", "==", studentId)
      .where("status", "==", "pending")
      .limit(30)
      .get(),
    db.collection("goals").where("studentId", "==", studentId).get(),
    db.collection("streaks").doc(studentId).get(),
    db.collection("studyPlans").doc(`${studentId}_${ist.dateKey}`).get(),
    db.collection("userAchievements").where("studentId", "==", studentId).get(),
    readRecentDocuments(db.collection("dailyStats").where("studentId", "==", studentId), "dateKey", 42),
  ]);

  const profile = userSnap ? userSnap.data() as UserProfile | undefined : auth.user.profile;
  if (!profile) return NextResponse.json({ error: "Student profile not found." }, { status: 404 });
  const ownedAttempts = attemptsSnap.docs.map((d) => ({ ...d.data(), id: d.id }) as ExamAttemptRecord);
  const quizRecords = quizzesSnap.docs.map((d) => d.data());
  const todayExam = await getTodayExamState(studentId, { history: { attempts: ownedAttempts, quizzes: quizRecords } });
  const settings = settingsSnap.exists ? (settingsSnap.data() as UserSettings) : null;
  const attempts = ownedAttempts
    .sort((a, b) => (b.assignedDate || "").localeCompare(a.assignedDate || ""))
    .slice(0, 30);
  const completedExams = attempts.filter((a) => a.status === "completed" && a.scoreBreakdown);

  const latestExam = completedExams[0] ?? null;
  const prevExam = completedExams[1] ?? null;
  const scores = completedExams.map((e) => e.scoreBreakdown!.totalScore);
  const highestScore = scores.length > 0 ? Math.max(...scores) : null;
  const averageScore =
    scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  const recentImprovement =
    latestExam && prevExam
      ? latestExam.scoreBreakdown!.totalScore - prevExam.scoreBreakdown!.totalScore
      : null;

  const mastery = masterySnap.docs.map((d) => d.data() as MasteryDoc);
  const weakChapters = [...mastery]
    .filter((m) => m.totalAttempted > 0)
    .sort((a, b) => a.masteryPercent - b.masteryPercent)
    .slice(0, 6);

  const subjectMastery: Record<string, { attempted: number; correct: number; masteryPercent: number }> = {
    Physics: { attempted: 0, correct: 0, masteryPercent: 0 },
    Chemistry: { attempted: 0, correct: 0, masteryPercent: 0 },
    Botany: { attempted: 0, correct: 0, masteryPercent: 0 },
    Zoology: { attempted: 0, correct: 0, masteryPercent: 0 },
  };
  for (const m of mastery) {
    if (!subjectMastery[m.subject]) continue;
    subjectMastery[m.subject].attempted += m.totalAttempted;
    subjectMastery[m.subject].correct += m.totalCorrect;
  }
  for (const s of Object.keys(subjectMastery)) {
    const item = subjectMastery[s];
    item.masteryPercent =
      item.attempted > 0 ? Math.round((item.correct / item.attempted) * 1000) / 10 : 0;
  }

  const dailyStats = dailyStatsDocs
    .map(
      (d) =>
        d as {
          dateKey: string;
          questionsAnswered?: number;
          correctAnswers?: number;
          studySecondsObserved?: number;
          xpEarned?: number;
          examScore?: number;
        }
    );

  const reports = buildDailyAnswerReport(quizRecords as SavedQuizAttempt[], ownedAttempts);
  const totalQuestionsAnswered = [...reports.values()].reduce((acc, day) => acc + day.questionsAnswered, 0);
  const totalStudySeconds = dailyStats.reduce((acc, d) => acc + (d.studySecondsObserved || 0), 0);
  const todayStats = reports.get(ist.dateKey);
  const dailyAccuracy = todayStats?.questionsAnswered ? Math.round(todayStats.correct / todayStats.questionsAnswered * 1000) / 10 : null;
  const activityWindow = dailyAnswerWindow(reports, ist.dateKey, 35);
  const weekSlice = activityWindow.slice(-7);
  const weekQ = weekSlice.reduce((a, b) => a + b.questionsAnswered, 0);
  const weekCorrect = weekSlice.reduce((a, b) => a + b.correct, 0);
  const weeklyAccuracy = weekQ > 0 ? Math.round((weekCorrect / weekQ) * 1000) / 10 : null;

  let studyPlan: StudyPlan;
  if (studyPlanSnap.exists) {
    studyPlan = studyPlanSnap.data() as StudyPlan;
  } else {
    studyPlan = await buildDailyStudyPlan({
      studentId,
      dateKey: ist.dateKey,
      targetScore: profile.targetScore || 650,
      dailyStudyMinutes: settings?.dailyStudyMinutes || 360,
      weakChapters: weakChapters.map((w) => w.chapterName),
      dueRevisionsCount: revisionsSnap.size,
      dueMistakesCount: mistakesSnap.size,
      useAI: false,
    });
    await db.collection("studyPlans").doc(studyPlan.id).set(studyPlan);
  }

  const levelProgress = calculateLevelProgress(profile.totalXp || 0);
  const streak = streakSnap.exists
    ? (streakSnap.data() as { currentStreak: number; longestStreak: number })
    : { currentStreak: 0, longestStreak: 0 };

  return NextResponse.json({
    dateKey: ist.dateKey,
    profile,
    settings,
    levelProgress,
    streak,
    todayExam: {
      attempt: todayExam.attempt,
      examMeta: todayExam.exam
        ? {
            id: todayExam.exam.id,
            bookletCode: todayExam.exam.bookletCode,
            totalQuestions: todayExam.exam.totalQuestions,
            totalMarks: todayExam.exam.totalMarks,
            mainDurationMinutes: todayExam.exam.mainDurationMinutes,
            graceDurationMinutes: todayExam.exam.graceDurationMinutes,
          }
        : null,
      skipEligibility: todayExam.skipEligibility,
    },
    metrics: {
      latestScore: latestExam?.scoreBreakdown?.totalScore ?? null,
      highestScore,
      averageScore,
      recentImprovement,
      dailyAccuracy,
      weeklyAccuracy,
      totalQuestionsAnswered,
      totalStudySeconds,
      dueMistakesCount: mistakesSnap.size,
      dueRevisionsCount: revisionsSnap.size,
      unlockedAchievementsCount: achievementsSnap.size,
    },
    subjectMastery,
    weakChapters,
    recentExamScores: completedExams
      .slice(0, 14)
      .reverse()
      .map((e) => ({
        date: e.assignedDate,
        score: e.scoreBreakdown!.totalScore,
        accuracy: e.scoreBreakdown!.accuracyAmongAttempted,
      })),
    dailyActivity: activityWindow.map((day) => ({ ...day, xpEarned: dailyStats.find((stats) => stats.dateKey === day.dateKey)?.xpEarned ?? 0 })),
    quizzes: quizRecords
      .map((d) => d as { completedAt?: string; startedAt?: string })
      .sort((a, b) =>
        (b.completedAt || b.startedAt || "").localeCompare(a.completedAt || a.startedAt || "")
      )
      .slice(0, 20),
    goals: goalsSnap.docs.map((d) => d.data() as GoalRecord),
    studyPlan,
    revisionsPreview: revisionsSnap.docs.slice(0, 5).map((d) => d.data() as RevisionTask),
    mistakesPreview: mistakesSnap.docs.slice(0, 5).map((d) => d.data() as MistakeRecord),
  });
}
