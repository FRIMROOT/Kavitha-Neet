import { NextRequest, NextResponse } from "next/server";
import { OFFICIAL_TOPICS, OFFICIAL_UNITS } from "@/config/syllabus-2026";
import { TRAINING_LEVELS } from "@/lib/scheduling/training-blueprint";
import { authenticateRequest, resolveAuthorizedStudentId } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { APP_CONFIG } from "@/config/app-config";
import { getISTParts } from "@/lib/scheduling/ist-clock";
import { GuardianExcuseExamSchema } from "@/schemas/api-schemas";
import type {
  AIUsageStats,
  ExamAttemptRecord,
  SkipRecord,
  UserProfile,
} from "@/types/domain";

export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req, ["guardian"]);
  if ("error" in auth) return auth.error;

  const studentId = await resolveAuthorizedStudentId(
    auth.user,
    req.nextUrl.searchParams.get("studentId")
  );
  if (!studentId) {
    return NextResponse.json(
      { error: "No linked student found for this guardian account." },
      { status: 403 }
    );
  }

  const db = getAdminDb();
  const ist = getISTParts();

  const [
    studentSnap,
    attemptsSnap,
    skipSnap,
    masterySnap,
    examUsageSnap,
    learningUsageSnap,
    questionsSnap,
    reserveExamsSnap,
    todayExamSnap,
    automationSnap,
    alertsSnap,
    aiJobsSnap,
    dailyStatsSnap,
  ] = await Promise.all([
    db.collection("users").doc(studentId).get(),
    db
      .collection("examAttempts")
      .where("studentId", "==", studentId)
      .orderBy("assignedDate", "desc")
      .limit(30)
      .get(),
    db.collection("skipRecords").doc(`${studentId}_${ist.weekKey}`).get(),
    db.collection("masteryStats").where("studentId", "==", studentId).get(),
    db.collection("aiUsage").doc(`${ist.dateKey}_exam`).get(),
    db.collection("aiUsage").doc(`${ist.dateKey}_learning`).get(),
    db.collection("questions").select("subject", "validationStatus", "chapterId", "topicId", "estimatedTrainingLevel", "authoredBy", "sourceType").get(),
    db
      .collection("exams")
      .where("isReserve", "==", true)
      .where("status", "==", "published")
      .get(),
    db
      .collection("exams")
      .where("assignedDate", "==", ist.dateKey)
      .where("status", "==", "published")
      .limit(1)
      .get(),
    db.collection("automationRuns").orderBy("startedAt", "desc").limit(15).get(),
    db.collection("systemAlerts").orderBy("createdAt", "desc").limit(15).get(),
    db
      .collection("aiJobs")
      .where("status", "==", "failed_pending_retry")
      .limit(25)
      .get(),
    db
      .collection("dailyStats")
      .where("studentId", "==", studentId)
      .orderBy("dateKey", "desc")
      .limit(30)
      .get(),
  ]);

  const student = studentSnap.data() as UserProfile;
  const attempts = attemptsSnap.docs.map((d) => d.data() as ExamAttemptRecord);
  const completed = attempts.filter((a) => a.status === "completed" && a.scoreBreakdown);
  const scores = completed.map((a) => a.scoreBreakdown!.totalScore);

  const skipRecord = skipSnap.exists
    ? (skipSnap.data() as SkipRecord)
    : {
        id: `${studentId}_${ist.weekKey}`,
        studentId,
        weekKey: ist.weekKey,
        weeklyAllowance: APP_CONFIG.skips.weeklyLimit,
        skipsUsed: 0,
        skippedDates: [],
        updatedAt: new Date().toISOString(),
      };

  const defaultUsage = (engine: "exam" | "learning"): AIUsageStats => ({
    id: `${ist.dateKey}_${engine}`,
    dateKey: ist.dateKey,
    engine,
    dailyLimit:
      engine === "exam" ? APP_CONFIG.ai.examDailyLimit : APP_CONFIG.ai.learningDailyLimit,
    requestsUsed: 0,
    failedRequests: 0,
    inputTokens: 0,
    outputTokens: 0,
    estimatedCostUsd: 0,
    lastSuccessAt: null,
    lastErrorAt: null,
  });

  const examAI = examUsageSnap.exists
    ? { ...defaultUsage("exam"), ...examUsageSnap.data() as Partial<AIUsageStats> }
    : defaultUsage("exam");
  const learningAI = learningUsageSnap.exists
    ? { ...defaultUsage("learning"), ...learningUsageSnap.data() as Partial<AIUsageStats> }
    : defaultUsage("learning");

  const bankBySubject: Record<string, number> = {
    Physics: 0,
    Chemistry: 0,
    Botany: 0,
    Zoology: 0,
  };
  let acceptedCount = 0;
  let rejectedCount = 0;
  let quarantinedCount = 0;
  const topicChapters = new Map(OFFICIAL_TOPICS.map((topic) => [topic.id, topic.chapterId]));
  const coveredTopics = new Set<string>();
  const byTrainingLevel: Record<number, number> = Object.fromEntries(TRAINING_LEVELS.map((level) => [level, 0]));
  let numericalTemplates = 0;
  let previousYearQuestions = 0;
  for (const d of questionsSnap.docs) {
    const q = d.data() as { subject: string; validationStatus: string; chapterId: string; topicId?: string; estimatedTrainingLevel?: number; authoredBy?: string; sourceType?: string };
    if (q.validationStatus === "auto_accepted") {
      acceptedCount += 1;
      if (bankBySubject[q.subject] !== undefined) bankBySubject[q.subject] += 1;
      if (q.topicId && topicChapters.get(q.topicId) === q.chapterId) coveredTopics.add(q.topicId);
      if (q.estimatedTrainingLevel && byTrainingLevel[q.estimatedTrainingLevel] !== undefined) byTrainingLevel[q.estimatedTrainingLevel] += 1;
      if (q.authoredBy === "deterministic") numericalTemplates += 1;
      if (q.sourceType === "pyq") previousYearQuestions += 1;
    } else if (q.validationStatus === "rejected") {
      rejectedCount += 1;
    } else if (q.validationStatus === "quarantined") {
      quarantinedCount += 1;
    }
  }

  const aiJobs = aiJobsSnap.docs.map((d) => d.data() as { engine: "exam" | "learning" });
  const queuedExamJobs = aiJobs.filter((j) => j.engine === "exam").length;
  const queuedLearningJobs = aiJobs.filter((j) => j.engine === "learning").length;

  return NextResponse.json({
    dateKey: ist.dateKey,
    weekKey: ist.weekKey,
    student: {
      uid: student.uid,
      displayName: student.displayName,
      targetScore: student.targetScore,
      targetExamDate: student.targetExamDate,
      totalXp: student.totalXp,
      level: student.level,
    },
    performance: {
      latestScore: completed[0]?.scoreBreakdown?.totalScore ?? null,
      personalBest: scores.length ? Math.max(...scores) : null,
      averageScore: scores.length
        ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
        : null,
      completedCount: completed.length,
      skippedCount: attempts.filter((a) => a.status === "skipped").length,
      missedCount: attempts.filter((a) => a.status === "missed").length,
      excusedCount: attempts.filter((a) => a.status === "excused").length,
    },
    attempts,
    skipRecord,
    mastery: masterySnap.docs.map((d) => d.data()),
    dailyStats: dailyStatsSnap.docs.map((d) => d.data()),
    aiMonitor: {
      examAI,
      learningAI,
      queuedExamJobs,
      queuedLearningJobs,
      combinedBudgetDaily: APP_CONFIG.ai.examDailyLimit + APP_CONFIG.ai.learningDailyLimit,
    },
    questionBank: {
      totalEligible: acceptedCount,
      rejected: rejectedCount,
      quarantined: quarantinedCount,
      bySubject: bankBySubject,
      byTrainingLevel,
      coverage: { unitCount: OFFICIAL_UNITS.length, topicCount: OFFICIAL_TOPICS.length, mappedTopics: coveredTopics.size },
      numericalTemplates,
      previousYearQuestions,
      reserveExamsCount: reserveExamsSnap.size,
      todayPaperReady: !todayExamSnap.empty,
    },
    automationRuns: automationSnap.docs.map((d) => d.data()),
    systemAlerts: alertsSnap.docs.map((d) => d.data()),
  });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["guardian"]);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = GuardianExcuseExamSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid excuse payload", issues: parsed.error.issues }, { status: 400 });
  }

  const authorizedStudentId = await resolveAuthorizedStudentId(auth.user, parsed.data.studentId);
  if (!authorizedStudentId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = getAdminDb();
  const attId = `${authorizedStudentId}_${parsed.data.assignedDate}`;
  const now = new Date().toISOString();

  await db
    .collection("examAttempts")
    .doc(attId)
    .set(
      {
        id: attId,
        studentId: authorizedStudentId,
        examId: `exam_${parsed.data.assignedDate.replace(/-/g, "")}`,
        assignedDate: parsed.data.assignedDate,
        status: "excused",
        excuseReason: `Guardian excused: ${parsed.data.reason}`,
        updatedAt: now,
      },
      { merge: true }
    );

  return NextResponse.json({ ok: true, attemptId: attId, status: "excused" });
}
