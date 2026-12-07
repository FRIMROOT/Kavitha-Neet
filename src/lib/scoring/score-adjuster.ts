import crypto from "crypto";
import { getAdminDb } from "@/lib/firebase/admin";
import { scoreExamDeterministic } from "@/lib/scoring/scoring-engine";
import type { ExamAttemptRecord, ExamRecord, ProtectedAnswerKey } from "@/types/domain";

export type FaultResolutionAction = "retire_grant_bonus_all" | "correct_answer_key" | "dismiss_valid";

/**
 * Pure policy calculator for invalid/corrected exam questions:
 * - "retire_grant_bonus_all": Grants +4 marks to all candidates on a retired/defective question
 *   by overriding that question's effective key for affected attempts via documented adjustment.
 * - "correct_answer_key": Re-evaluates affected attempts with the corrected option (1-4).
 */
export async function resolveFaultyQuestionAndAdjustScores(params: {
  reportId: string;
  questionId: string;
  action: FaultResolutionAction;
  correctedOption?: 1 | 2 | 3 | 4;
  notes: string;
}): Promise<{ adjustedAttemptsCount: number }> {
  const db = getAdminDb();
  const now = new Date().toISOString();

  if (params.action === "dismiss_valid") {
    await db.collection("questions").doc(params.questionId).update({
      validationStatus: "auto_accepted",
      updatedAt: now,
    });
    await db.collection("questionReports").doc(params.reportId).update({
      status: "dismissed_valid",
      resolutionNotes: params.notes,
      resolvedAt: now,
    });
    return { adjustedAttemptsCount: 0 };
  }

  if (params.action === "retire_grant_bonus_all") {
    await db.collection("questions").doc(params.questionId).update({
      validationStatus: "retired",
      updatedAt: now,
    });
  } else if (params.action === "correct_answer_key" && params.correctedOption) {
    await db.collection("questionAnswerKeys").doc(params.questionId).update({
      correctOption: params.correctedOption,
      validatedAt: now,
    });
    await db.collection("questions").doc(params.questionId).update({
      validationStatus: "auto_accepted",
      updatedAt: now,
    });
  }

  // Scan recent completed attempts containing this question
  const completedSnap = await db
    .collection("examAttempts")
    .where("status", "==", "completed")
    .limit(50)
    .get();

  let adjustedAttemptsCount = 0;

  for (const attDoc of completedSnap.docs) {
    const attempt = attDoc.data() as ExamAttemptRecord;
    if (!attempt.scoreBreakdown) continue;

    const [examSnap, keySnap] = await Promise.all([
      db.collection("exams").doc(attempt.examId).get(),
      db.collection("examAnswerKeys").doc(attempt.examId).get(),
    ]);
    if (!examSnap.exists || !keySnap.exists) continue;

    const exam = examSnap.data() as ExamRecord;
    const matchQ = exam.questions.find((q) => q.id === params.questionId);
    if (!matchQ) continue;

    const rawKeys = (keySnap.data() as { keys: Record<string, ProtectedAnswerKey> }).keys;
    const effectiveKeys = new Map<string, ProtectedAnswerKey>(Object.entries(rawKeys));

    // Apply adjustment policy to the in-exam answer key snapshot
    const existingKey = effectiveKeys.get(params.questionId);
    if (!existingKey) continue;

    let adjustedResponses = attempt.responses;
    if (params.action === "retire_grant_bonus_all") {
      // Standard NEET bonus policy: all students receive +4 for a dropped defective question
      adjustedResponses = attempt.responses.map((r) =>
        r.questionNumber === matchQ.questionNumber
          ? { ...r, selectedOptions: [existingKey.correctOption], status: "answered" as const }
          : r
      );
    } else if (params.action === "correct_answer_key" && params.correctedOption) {
      effectiveKeys.set(params.questionId, {
        ...existingKey,
        correctOption: params.correctedOption,
      });
    }

    const { breakdown } = scoreExamDeterministic({
      questions: exam.questions,
      answerKeys: effectiveKeys,
      responses: adjustedResponses,
      gradedAt: now,
    });

    const previousScore = attempt.scoreBreakdown.totalScore;
    const delta = breakdown.totalScore - previousScore;
    if (delta !== 0) {
      const adjId = `adj_${crypto.randomUUID().slice(0, 12)}`;
      await db.collection("scoreAdjustments").doc(adjId).set({
        id: adjId,
        studentId: attempt.studentId,
        attemptId: attempt.id,
        examId: attempt.examId,
        questionId: params.questionId,
        policy: params.action,
        previousScore,
        newScore: breakdown.totalScore,
        delta,
        notes: params.notes,
        createdAt: now,
      });

      await attDoc.ref.update({
        scoreBreakdown: breakdown,
        updatedAt: now,
      });
      adjustedAttemptsCount += 1;
    }
  }

  await db.collection("questionReports").doc(params.reportId).update({
    status: params.action,
    resolutionNotes: params.notes,
    resolvedAt: now,
  });

  return { adjustedAttemptsCount };
}
