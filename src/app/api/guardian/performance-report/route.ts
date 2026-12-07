import { NextRequest, NextResponse } from "next/server";
import { APP_CONFIG } from "@/config/app-config";
import { callLearningAI } from "@/lib/ai/clients/learning-client";
import { PROMPT_VERSIONS } from "@/lib/ai/shared/prompt-versions";
import { getAdminDb } from "@/lib/firebase/admin";
import { authenticateRequest, resolveAuthorizedStudentId } from "@/lib/firebase/auth-guard";
import { getISTParts } from "@/lib/scheduling/ist-clock";
import { GuardianReportAISchema } from "@/schemas/ai-schemas";
import type { ExamAttemptRecord, UserProfile } from "@/types/domain";

export interface GuardianPerformanceReport {
  id: string;
  studentId: string;
  weekKey: string;
  dateKey: string;
  headline: string;
  summary: string;
  strengths: string[];
  risksAndGaps: string[];
  recommendedFocus: string[];
  generatedBy: "ai" | "deterministic";
  createdAt: string;
}

function buildDeterministicReport(params: {
  studentId: string;
  studentName: string;
  targetScore: number;
  weekKey: string;
  dateKey: string;
  completedCount: number;
  averageScore: number | null;
  latestScore: number | null;
  weeklyQuestions: number;
  weeklyAccuracy: number | null;
  weakChapters: string[];
}): GuardianPerformanceReport {
  const scoreSummary =
    params.latestScore !== null
      ? `Latest full mock exam score is ${params.latestScore}/720 (average ${params.averageScore ?? params.latestScore}/720 across ${params.completedCount} completed mock(s)), against the target of ${params.targetScore}/720.`
      : `No full 180-question NEET mock exams have been completed yet toward the ${params.targetScore}/720 target.`;

  const practiceSummary =
    params.weeklyQuestions > 0
      ? `Over the past 7 days, ${params.studentName} answered ${params.weeklyQuestions} questions${params.weeklyAccuracy !== null ? ` with ${params.weeklyAccuracy}% accuracy` : ""}.`
      : "No practice or mock question volume has been logged in the last 7 days yet.";

  return {
    id: `${params.studentId}_${params.weekKey}`,
    studentId: params.studentId,
    weekKey: params.weekKey,
    dateKey: params.dateKey,
    headline: `Weekly NEET Preparation Snapshot (${params.weekKey})`,
    summary: `${scoreSummary} ${practiceSummary}`,
    strengths: [
      params.completedCount > 0
        ? `Completed ${params.completedCount} full 180-question OMR examination(s).`
        : "Daily OMR mock structure and study plan are ready for first attempt.",
      params.weeklyAccuracy !== null && params.weeklyAccuracy >= 70
        ? `Strong 7-day accuracy of ${params.weeklyAccuracy}% across attempted questions.`
        : "Consistent daily tracking is active across Physics, Chemistry, Botany, and Zoology.",
    ],
    risksAndGaps: [
      params.weakChapters.length > 0
        ? `Chapters under 65% mastery requiring focused reinforcement: ${params.weakChapters.join(", ")}.`
        : "Insufficient chapter-level sample size yet to isolate specific weak topics.",
    ],
    recommendedFocus: [
      params.weakChapters[0]
        ? `Complete a targeted chapter quiz and AI Teacher review on ${params.weakChapters[0]}.`
        : "Complete today's 180-question NEET OMR mock and 20-question Daily Quiz.",
      "Clear all due spaced-repetition revisions (1/3/7/14/30-day cycle) before adding new topics.",
    ],
    generatedBy: "deterministic",
    createdAt: new Date().toISOString(),
  };
}

async function computeReportInputs(studentId: string) {
  const db = getAdminDb();
  const ist = getISTParts();

  const [studentSnap, attemptsSnap, masterySnap, dailyStatsSnap] = await Promise.all([
    db.collection("users").doc(studentId).get(),
    db
      .collection("examAttempts")
      .where("studentId", "==", studentId)
      .orderBy("assignedDate", "desc")
      .limit(20)
      .get(),
    db.collection("masteryStats").where("studentId", "==", studentId).get(),
    db
      .collection("dailyStats")
      .where("studentId", "==", studentId)
      .orderBy("dateKey", "desc")
      .limit(30)
      .get(),
  ]);

  const student = studentSnap.data() as UserProfile | undefined;
  const completed = attemptsSnap.docs
    .map((d) => d.data() as ExamAttemptRecord)
    .filter((a) => a.status === "completed" && a.scoreBreakdown);
  const scores = completed.map((a) => a.scoreBreakdown!.totalScore);
  const latestScore = scores[0] ?? null;
  const averageScore =
    scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;

  const daily = dailyStatsSnap.docs.map(
    (d) => d.data() as { questionsAnswered?: number; correctAnswers?: number }
  );
  const weekSlice = daily.slice(0, 7);
  const weeklyQuestions = weekSlice.reduce((a, b) => a + (b.questionsAnswered || 0), 0);
  const weeklyCorrect = weekSlice.reduce((a, b) => a + (b.correctAnswers || 0), 0);
  const weeklyAccuracy =
    weeklyQuestions > 0 ? Math.round((weeklyCorrect / weeklyQuestions) * 1000) / 10 : null;

  const weakChapters = masterySnap.docs
    .map((d) => d.data() as { chapterName: string; masteryPercent: number; totalAttempted: number })
    .filter((c) => c.totalAttempted > 0 && c.masteryPercent < 65)
    .sort((a, b) => a.masteryPercent - b.masteryPercent)
    .slice(0, 4)
    .map((c) => `${c.chapterName} (${c.masteryPercent}%)`);

  return {
    ist,
    studentName: student?.displayName ?? "Student",
    targetScore: student?.targetScore ?? 650,
    completedCount: completed.length,
    latestScore,
    averageScore,
    weeklyQuestions,
    weeklyAccuracy,
    weakChapters,
  };
}

export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req, ["guardian"]);
  if ("error" in auth) return auth.error;

  const studentId = await resolveAuthorizedStudentId(
    auth.user,
    req.nextUrl.searchParams.get("studentId")
  );
  if (!studentId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = getAdminDb();
  const ist = getISTParts();
  const reportId = `${studentId}_${ist.weekKey}`;
  const snap = await db.collection("guardianReports").doc(reportId).get();

  if (snap.exists) {
    return NextResponse.json({ report: snap.data() as GuardianPerformanceReport });
  }

  const metrics = await computeReportInputs(studentId);
  const fallback = buildDeterministicReport({
    studentId,
    studentName: metrics.studentName,
    targetScore: metrics.targetScore,
    weekKey: ist.weekKey,
    dateKey: ist.dateKey,
    completedCount: metrics.completedCount,
    averageScore: metrics.averageScore,
    latestScore: metrics.latestScore,
    weeklyQuestions: metrics.weeklyQuestions,
    weeklyAccuracy: metrics.weeklyAccuracy,
    weakChapters: metrics.weakChapters,
  });

  return NextResponse.json({ report: fallback });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["guardian"]);
  if ("error" in auth) return auth.error;

  const studentId = await resolveAuthorizedStudentId(
    auth.user,
    req.nextUrl.searchParams.get("studentId")
  );
  if (!studentId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = getAdminDb();
  const metrics = await computeReportInputs(studentId);
  const reportId = `${studentId}_${metrics.ist.weekKey}`;

  let report = buildDeterministicReport({
    studentId,
    studentName: metrics.studentName,
    targetScore: metrics.targetScore,
    weekKey: metrics.ist.weekKey,
    dateKey: metrics.ist.dateKey,
    completedCount: metrics.completedCount,
    averageScore: metrics.averageScore,
    latestScore: metrics.latestScore,
    weeklyQuestions: metrics.weeklyQuestions,
    weeklyAccuracy: metrics.weeklyAccuracy,
    weakChapters: metrics.weakChapters,
  });

  if (process.env.GEMINI_LEARNING_API_KEY) {
    try {
      const aiRes = await callLearningAI({
        model: APP_CONFIG.ai.models.learningTeacher,
        promptVersion: PROMPT_VERSIONS.studyPlan,
        taskName: "guardian_performance_report",
        priority: "normal",
        systemInstruction:
          "You are a concise NEET UG academic advisor writing an honest weekly progress brief for a parent/guardian based strictly on observed metrics.",
        prompt: JSON.stringify({
          weekKey: metrics.ist.weekKey,
          targetScore: metrics.targetScore,
          completedMockExams: metrics.completedCount,
          latestScoreOutOf720: metrics.latestScore,
          averageScoreOutOf720: metrics.averageScore,
          last7DaysQuestions: metrics.weeklyQuestions,
          last7DaysAccuracyPercent: metrics.weeklyAccuracy,
          weakChaptersUnder65Percent: metrics.weakChapters,
        }),
        schema: GuardianReportAISchema,
        temperature: 0.25,
      });

      report = {
        id: reportId,
        studentId,
        weekKey: metrics.ist.weekKey,
        dateKey: metrics.ist.dateKey,
        headline: aiRes.data.headline,
        summary: aiRes.data.summary,
        strengths: aiRes.data.strengths,
        risksAndGaps: aiRes.data.risksAndGaps,
        recommendedFocus: aiRes.data.recommendedFocus,
        generatedBy: "ai",
        createdAt: new Date().toISOString(),
      };
    } catch {
      // Fall back cleanly to deterministic report if quota/AI unavailable
    }
  }

  await db.collection("guardianReports").doc(reportId).set(report);
  return NextResponse.json({ report });
}
