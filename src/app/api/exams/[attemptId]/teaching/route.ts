import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  buildExplanationCacheKey,
} from "@/lib/ai/exam/wrong-answer-teacher";
import { processExamTeaching } from "@/lib/ai/exam/exam-teaching-jobs";
import { computeChapterMastery } from "@/lib/revision/spaced-repetition";
import { buildXPEvent, calculateLevelProgress } from "@/lib/xp/xp-engine";
import type {
  ExamAttemptRecord,
  ExamRecord,
  UserProfile,
  WrongAnswerTeaching,
} from "@/types/domain";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const { attemptId } = await context.params;
  if (!/^(?!__.*__$)[\w-]{1,150}$/.test(attemptId)) return NextResponse.json({ error: "Invalid attempt ID." }, { status: 400 });
  const db = getAdminDb();
  const attRef = db.collection("examAttempts").doc(attemptId);
  const attSnap = await attRef.get();
  if (!attSnap.exists) {
    return NextResponse.json({ error: "Exam attempt not found." }, { status: 404 });
  }

  const attempt = attSnap.data() as ExamAttemptRecord;
  if (attempt.studentId !== auth.user.uid) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (attempt.status !== "completed") {
    return NextResponse.json({ error: "Exam must be scored before teaching." }, { status: 400 });
  }

  return NextResponse.json(await processExamTeaching(attempt));
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const { attemptId } = await context.params;
  const body = (await req.json().catch(() => null)) as {
    questionId?: string;
    selectedOption?: number;
    cacheKey?: string;
  } | null;

  const safeId = /^(?!__.*__$)[\w-]{1,230}$/;
  if (!body?.questionId || !safeId.test(body.questionId) || !body.cacheKey || !safeId.test(body.cacheKey) ||
      !body.selectedOption || ![1, 2, 3, 4].includes(body.selectedOption) || !safeId.test(attemptId)) {
    return NextResponse.json(
      { error: "questionId, cacheKey, and selectedOption are required." },
      { status: 400 }
    );
  }

  const db = getAdminDb();
  const [attSnap, teachingSnap, qSnap, userSnap] = await Promise.all([
    db.collection("examAttempts").doc(attemptId).get(),
    db.collection("aiExplanations").doc(body.cacheKey).get(),
    db.collection("questions").doc(body.questionId).get(),
    db.collection("users").doc(auth.user.uid).get(),
  ]);

  if (!attSnap.exists || !teachingSnap.exists) {
    return NextResponse.json({ error: "Teaching follow-up not found." }, { status: 404 });
  }
  const attempt = attSnap.data() as ExamAttemptRecord;
  if (attempt.studentId !== auth.user.uid) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const teaching = teachingSnap.data() as WrongAnswerTeaching;
  const exam = (await db.collection("exams").doc(attempt.examId).get()).data() as ExamRecord | undefined;
  const question = exam?.questions.find(({ id }) => id === body.questionId);
  const response = attempt.responses?.find(({ questionNumber }) => questionNumber === question?.questionNumber);
  const originalSelection = response?.status === "answered" ? response.selectedOptions[0] ?? null : null;
  if (attempt.status !== "completed" || !question || teaching.questionId !== question.id ||
      body.cacheKey !== buildExplanationCacheKey(question.id, question.version, originalSelection, teaching.language)) {
    return NextResponse.json({ error: "This follow-up does not belong to the completed examination." }, { status: 403 });
  }
  const followUp = teaching.followUpQuestion;
  if (!followUp) {
    return NextResponse.json({ error: "No follow-up question available." }, { status: 400 });
  }

  const isCorrect = body.selectedOption === followUp.correctOption;
  const now = new Date().toISOString();
  const practiceId = `prac_${crypto.randomUUID().slice(0, 12)}`;

  await db.collection("practiceAttempts").doc(practiceId).set({
    id: practiceId,
    studentId: auth.user.uid,
    sourceAttemptId: attemptId,
    questionId: body.questionId,
    selectedOption: body.selectedOption,
    correctOption: followUp.correctOption,
    isCorrect,
    createdAt: now,
  });

  let xpAwarded = 0;
  if (isCorrect) {
    const ev = buildXPEvent({
      studentId: auth.user.uid,
      action: "correctPracticeAnswer",
      idempotencyKey: `followup_${attemptId}_${body.questionId}`,
    });
    const existingEv = await db.collection("xpEvents").doc(ev.id).get();
    if (!existingEv.exists) {
      const user = userSnap.data() as UserProfile;
      const newTotalXp = (user.totalXp || 0) + ev.xp;
      await db.collection("xpEvents").doc(ev.id).set(ev);
      await db.collection("users").doc(auth.user.uid).update({
        totalXp: newTotalXp,
        level: calculateLevelProgress(newTotalXp).level,
        updatedAt: now,
      });
      xpAwarded = ev.xp;
    }

    if (qSnap.exists) {
      const qData = qSnap.data() as { chapterId: string; chapterName: string; subject: string };
      const mRef = db.collection("masteryStats").doc(`${auth.user.uid}_${qData.chapterId}`);
      const mSnap = await mRef.get();
      const prev = mSnap.exists
        ? (mSnap.data() as { totalAttempted: number; totalCorrect: number })
        : { totalAttempted: 0, totalCorrect: 0 };
      const totalAttempted = prev.totalAttempted + 1;
      const totalCorrect = prev.totalCorrect + 1;
      await mRef.set(
        {
          id: `${auth.user.uid}_${qData.chapterId}`,
          studentId: auth.user.uid,
          chapterId: qData.chapterId,
          chapterName: qData.chapterName,
          subject: qData.subject,
          totalAttempted,
          totalCorrect,
          masteryPercent: computeChapterMastery({ totalAttempted, totalCorrect }),
          updatedAt: now,
        },
        { merge: true }
      );
    }
  }

  return NextResponse.json({
    isCorrect,
    correctOption: followUp.correctOption,
    explanation: followUp.explanation,
    xpAwarded,
  });
}
