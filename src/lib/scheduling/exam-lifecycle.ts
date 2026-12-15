import { APP_CONFIG } from "@/config/app-config";
import type { DocumentData } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { QuestionExposure, playablePublishedPapers, questionExposureMarker, readQuestionExposure, readStudentQuestionExposure, unusedQuestions } from "@/lib/questions/question-exposure";
import {
  buildMergedMistakeRecord,
  computeChapterMastery,
  computeNextRevisionSchedule,
} from "@/lib/revision/spaced-repetition";
import {
  computeExamDeadlines,
  evaluateSkipEligibility,
  getISTParts,
  resolveAuthoritativeExamStatus,
} from "@/lib/scheduling/ist-clock";
import { scoreExamDeterministic } from "@/lib/scoring/scoring-engine";
import { TRAINING_BLUEPRINT_VERSION } from "@/lib/scheduling/training-blueprint";
import { buildXPEvent, calculateLevelProgress } from "@/lib/xp/xp-engine";
import { syncStudentProgress } from "@/lib/xp/progress-sync";
import type {
  ExamAttemptRecord,
  ExamRecord,
  MistakeRecord,
  OMRBubbleAnswer,
  ProtectedAnswerKey,
  SkipRecord,
  UserProfile,
} from "@/types/domain";

export function attemptDocId(studentId: string, assignedDate: string): string {
  return `${studentId}_${assignedDate}`;
}

export function skipDocId(studentId: string, weekKey: string): string {
  return `${studentId}_${weekKey}`;
}

const RUNNING_EXAM_STATUSES = ["in_progress", "grace_period"];
const PENDING_OMR_STATUSES = ["awaiting_omr", "review_required", "omr_uploaded", "recognizing", "evaluating"];
/**
 * Fetches today's exam & attempt, automatically enforcing deadline transitions
 * (in_progress -> grace_period -> awaiting_omr) on the server even if the browser was closed.
 */
export async function getTodayExamState(studentId: string, options?: {
  history?: { attempts: ExamAttemptRecord[]; quizzes: DocumentData[] };
  includePendingUploads?: boolean;
}) {
  const db = getAdminDb();
  const ist = getISTParts();
  const dateKey = ist.dateKey;
  const attId = attemptDocId(studentId, dateKey);

  let attempt: ExamAttemptRecord | null = null;
  const history = options?.history;
  const statuses = options?.includePendingUploads ? PENDING_OMR_STATUSES : RUNNING_EXAM_STATUSES;
  if (history) {
    const today = history.attempts.find((item) => item.id === attId);
    attempt = options?.includePendingUploads && today && statuses.includes(today.status) ? today
      : history.attempts.find((item) => statuses.includes(item.status)) ?? today ?? null;
  } else {
    const todayRef = db.collection("examAttempts").doc(attId);
    const today = options?.includePendingUploads ? (await todayRef.get()).data() as ExamAttemptRecord | undefined : undefined;
    if (today && statuses.includes(today.status)) {
      attempt = today;
    } else {
      const activeSnap = await db.collection("examAttempts").where("studentId", "==", studentId)
        .where("status", "in", statuses).limit(1).get();
      if (!activeSnap.empty) attempt = activeSnap.docs[0].data() as ExamAttemptRecord;
      else attempt = (options?.includePendingUploads ? today : (await todayRef.get()).data() as ExamAttemptRecord | undefined) ?? null;
    }
  }
  let exposurePromise: ReturnType<typeof readStudentQuestionExposure> | undefined;
  const loadExposure = () => exposurePromise ??= (
    history ? readQuestionExposure(db, history.quizzes, history.attempts) : readStudentQuestionExposure(db, studentId)
  );

  // Enforce deadline transition if in_progress or grace_period
  if (attempt && (attempt.status === "in_progress" || attempt.status === "grace_period")) {
    const resolved = resolveAuthoritativeExamStatus({
      currentStatus: attempt.status,
      startedAt: attempt.startedAt,
      mainDeadline: attempt.mainDeadline,
      finalDeadline: attempt.finalDeadline,
    });
    if (resolved.status !== attempt.status) {
      const nowIso = new Date().toISOString();
      const graceUsed = resolved.status === "grace_period" || attempt.graceUsed || resolved.isExpired;
      await db
        .collection("examAttempts")
        .doc(attempt.id)
        .update({
          status: resolved.status,
          graceUsed,
          ...(resolved.isExpired && !attempt.endedAt ? { endedAt: attempt.finalDeadline ?? nowIso } : {}),
          updatedAt: nowIso,
        });
      attempt = {
        ...attempt,
        status: resolved.status,
        graceUsed,
        endedAt: resolved.isExpired && !attempt.endedAt ? (attempt.finalDeadline ?? nowIso) : attempt.endedAt,
      };
    }
  }

  const papers = db.collection("exams");
  const published = papers.where("status", "==", "published");
  let exam: ExamRecord | null = null;
  let freshPaperPending = false;
  if (attempt?.examId) {
    exam = (await papers.doc(attempt.examId).get()).data() as ExamRecord | undefined ?? null;
  } else if (!attempt) {
    const [scheduled, reserves] = await Promise.all([
      published.where("assignedDate", "==", dateKey).get(),
      published.where("isReserve", "==", true).get(),
    ]);
    const candidates = playablePublishedPapers([...scheduled.docs, ...reserves.docs].map((doc) => ({ ...doc.data(), id: doc.id }) as ExamRecord))
      .filter((paper) => !paper.isReserve || paper.blueprintVersion === TRAINING_BLUEPRINT_VERSION)
      .sort((a, b) => Number(a.paperMode === "revision") - Number(b.paperMode === "revision") ||
        Number(a.isReserve) - Number(b.isReserve) || Number(Boolean(b.supersedesExamId)) - Number(Boolean(a.supersedesExamId)));
    const chooseFresh = async (options: ExamRecord[]) => {
      if (!options.length) return null;
      const [exposure, release] = await Promise.all([loadExposure(), db.getAll(...options.map((paper) =>
        db.collection("examAvailability").doc(paper.id)))]);
      const held = new Set(release.filter((doc) => doc.data()?.withholdNewStarts === true).map(({ id }) => id));
      return options.find((paper) => !held.has(paper.id) && paper.totalQuestions === APP_CONFIG.exam.totalQuestions &&
        paper.questions.length === APP_CONFIG.exam.totalQuestions &&
        unusedQuestions(paper.questions, paper.paperMode === "revision" ? new QuestionExposure() : exposure).length === APP_CONFIG.exam.totalQuestions) ?? null;
    };
    exam = await chooseFresh(candidates);
    if (!exam) {
      const earlier = papers.where("assignedDate", "<", dateKey).orderBy("assignedDate", "desc");
      const superseded = new Set<string>();
      const pageSize = 12;
      let page = await earlier.limit(pageSize).get();
      while (page.size) {
        const records = page.docs.map((doc) => ({ ...doc.data(), id: doc.id }) as ExamRecord);
        for (const paper of records) {
          if (paper.status === "published" && paper.supersedesExamId) superseded.add(paper.supersedesExamId);
        }
        exam = await chooseFresh(playablePublishedPapers(records).filter((paper) =>
          !superseded.has(paper.id) && paper.paperMode !== "revision" && paper.blueprintVersion === TRAINING_BLUEPRINT_VERSION));
        if (exam || page.size < pageSize) break;
        page = await earlier.startAfter(page.docs[page.docs.length - 1]).limit(pageSize).get();
      }
    }
    freshPaperPending = !exam && candidates.length > 0;
  }

  const skipSnap = await db.collection("skipRecords").doc(skipDocId(studentId, ist.weekKey)).get();
  const skipRecord = skipSnap.exists ? (skipSnap.data() as SkipRecord) : null;
  const skipEligibility = evaluateSkipEligibility({
    skipRecord,
    attemptStatus: attempt?.status ?? (exam ? "available" : "scheduled"),
    startedAt: attempt?.startedAt ?? null,
    assignedDateKey: dateKey,
  });

  return {
    dateKey,
    weekKey: ist.weekKey,
    exam,
    freshPaperPending,
    attempt,
    skipEligibility,
  };
}

export async function startExamTransaction(studentId: string, requestedExamId?: string) {
  const db = getAdminDb();
  const ist = getISTParts();
  const dateKey = ist.dateKey;
  const attId = attemptDocId(studentId, dateKey);

  // Prevent starting if any other attempt is currently active
  const activeSnap = await db
    .collection("examAttempts")
    .where("studentId", "==", studentId)
    .where("status", "in", ["in_progress", "grace_period"])
    .limit(1)
    .get();
  if (!activeSnap.empty) {
    return activeSnap.docs[0].data() as ExamAttemptRecord;
  }

  const examId = requestedExamId ?? (await getTodayExamState(studentId)).exam?.id;
  if (!examId) throw new Error("A fresh full mock is being prepared. Try a short practice set in the meantime.");

  const attRef = db.collection("examAttempts").doc(attId);
  const marker = questionExposureMarker(db, studentId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(attRef);
    if (snap.exists) {
      const existing = snap.data() as ExamAttemptRecord;
      if (existing.startedAt || existing.status !== "available") {
        if (existing.status === "skipped" || existing.status === "completed") {
          throw new Error(`Today's examination is already ${existing.status}.`);
        }
        return existing;
      }
    }

    const [paper, revision, release] = await Promise.all([
      tx.get(db.collection("exams").doc(examId)), tx.get(marker), tx.get(db.collection("examAvailability").doc(examId)),
    ]);
    const candidate = paper.data() as ExamRecord | undefined;
    if (release.data()?.withholdNewStarts === true || !candidate || candidate.status !== "published" || (candidate.assignedDate > dateKey && !candidate.isReserve) ||
        ((candidate.isReserve || candidate.assignedDate < dateKey) && candidate.blueprintVersion !== TRAINING_BLUEPRINT_VERSION) ||
        (candidate.paperMode === "revision" && candidate.assignedDate !== dateKey) ||
        candidate.totalQuestions !== APP_CONFIG.exam.totalQuestions || candidate.questions.length !== APP_CONFIG.exam.totalQuestions) {
      throw new Error("Requested examination is not open for today.");
    }
    const reserveClaim = candidate.isReserve ? db.collection("examReserveClaims").doc(examId) : null;
    if (reserveClaim && (await tx.get(reserveClaim)).exists) throw new Error("This reserve paper is already assigned.");
    if (!candidate.isReserve && !candidate.supersedesExamId) {
      const alternate = await tx.get(db.collection("exams").doc(examId + "_fresh"));
      const replacement = alternate.data() as ExamRecord | undefined;
      if (replacement?.status === "published" && replacement.supersedesExamId === examId) {
        throw new Error("A fresh booklet is available. Reload the exam page to open it.");
      }
    }
    const exposure = candidate.paperMode === "revision" ? new QuestionExposure() : await readStudentQuestionExposure(db, studentId, tx);
    if (unusedQuestions(candidate.questions, exposure).length !== candidate.totalQuestions) {
      throw new Error("This paper contains questions you have already seen. A fresh mock is being prepared.");
    }

    const nowDate = new Date();
    const deadlines = computeExamDeadlines(nowDate);
    const attempt: ExamAttemptRecord = {
      id: attId,
      studentId,
      examId,
      ...(candidate.paperMode ? { paperMode: candidate.paperMode } : {}),
      assignedDate: dateKey,
      status: "in_progress",
      startedAt: deadlines.startedAt,
      mainDeadline: deadlines.mainDeadline,
      finalDeadline: deadlines.finalDeadline,
      endedAt: null,
      omrUploadedAt: null,
      graceUsed: false,
      graceSecondsUsed: 0,
      durationSecondsObserved: 0,
      assignedQuestionIds: candidate.questions.map(({ id }) => id),
      omrUploadIds: [],
      responses: [],
      createdAt: deadlines.startedAt,
      updatedAt: deadlines.startedAt,
    };

    tx.set(attRef, attempt);
    tx.set(marker, { revision: Number(revision.data()?.revision ?? 0) + 1 });
    if (reserveClaim) tx.set(reserveClaim, { examId, attemptId: attId, assignedDate: dateKey });
    return attempt;
  });
}

export async function skipExamTransaction(studentId: string, reason?: string) {
  const db = getAdminDb();
  const now = new Date();
  const ist = getISTParts(now);
  const attRef = db.collection("examAttempts").doc(attemptDocId(studentId, ist.dateKey));
  const skipRef = db.collection("skipRecords").doc(skipDocId(studentId, ist.weekKey));

  return db.runTransaction(async (tx) => {
    const [attSnap, skipSnap] = await Promise.all([tx.get(attRef), tx.get(skipRef)]);
    const existingAtt = attSnap.exists ? (attSnap.data() as ExamAttemptRecord) : null;
    const existingSkip = skipSnap.exists ? (skipSnap.data() as SkipRecord) : null;

    const check = evaluateSkipEligibility({
      now,
      skipRecord: existingSkip,
      attemptStatus: existingAtt?.status ?? "available",
      startedAt: existingAtt?.startedAt ?? null,
      assignedDateKey: ist.dateKey,
    });

    if (!check.eligible) {
      throw new Error(check.reason || "Exam skip is not permitted.");
    }

    const nowIso = now.toISOString();
    const nextSkipRecord: SkipRecord = {
      id: skipDocId(studentId, ist.weekKey),
      studentId,
      weekKey: ist.weekKey,
      weeklyAllowance: APP_CONFIG.skips.weeklyLimit,
      skipsUsed: (existingSkip?.weekKey === ist.weekKey ? existingSkip.skipsUsed : 0) + 1,
      skippedDates: [
        ...(existingSkip?.weekKey === ist.weekKey ? existingSkip.skippedDates : []),
        ist.dateKey,
      ],
      updatedAt: nowIso,
    };

    const skippedAttempt: ExamAttemptRecord = {
      id: attemptDocId(studentId, ist.dateKey),
      studentId,
      examId: existingAtt?.examId ?? `exam_${ist.dateKey.replace(/-/g, "")}`,
      assignedDate: ist.dateKey,
      status: "skipped",
      startedAt: null,
      mainDeadline: null,
      finalDeadline: null,
      endedAt: nowIso,
      omrUploadedAt: null,
      graceUsed: false,
      graceSecondsUsed: 0,
      durationSecondsObserved: 0,
      omrUploadIds: [],
      responses: [],
      excuseReason: reason,
      createdAt: existingAtt?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    tx.set(skipRef, nextSkipRecord);
    tx.set(attRef, skippedAttempt);
    return {
      skippedAttempt,
      remainingSkips: nextSkipRecord.weeklyAllowance - nextSkipRecord.skipsUsed,
    };
  });
}

export async function finalizeAndScoreExamAttempt(params: {
  studentId: string;
  attemptId: string;
  reviewedUploadId: string;
  confirmedAnswers: OMRBubbleAnswer[];
}) {
  const db = getAdminDb();
  const attRef = db.collection("examAttempts").doc(params.attemptId);
  const attSnap = await attRef.get();
  if (!attSnap.exists) throw new Error("Exam attempt not found.");

  const attempt = attSnap.data() as ExamAttemptRecord;
  if (attempt.studentId !== params.studentId) {
    throw new Error("Unauthorized exam attempt access.");
  }
  if (attempt.status === "completed") {
    throw new Error("This examination has already been scored.");
  }
  if (
    attempt.status !== "review_required" || attempt.omrUploadIds?.[0] !== params.reviewedUploadId ||
    attempt.responses?.length !== APP_CONFIG.exam.totalQuestions
  ) {
    throw new Error(
      `OMR upload and recognition must complete before scoring (current status: '${attempt.status}').`
    );
  }

  const detectedRows = new Map(attempt.responses.map((row) => [row.questionNumber, row]));
  if (params.confirmedAnswers.some((row) => {
    const detected = detectedRows.get(row.questionNumber);
    return !detected || (!row.manuallyReviewed && (detected.needsReview || detected.status === "multiple_marked" ||
      detected.status !== row.status || detected.selectedOptions.length !== row.selectedOptions.length ||
      detected.selectedOptions.some((option) => !row.selectedOptions.includes(option))));
  })) throw new Error("Review every flagged or corrected response before scoring.");

  const [examSnap, keySnap, prevCompletedSnap] = await Promise.all([
    db.collection("exams").doc(attempt.examId).get(),
    db.collection("examAnswerKeys").doc(attempt.examId).get(),
    db
      .collection("examAttempts")
      .where("studentId", "==", params.studentId)
      .where("status", "==", "completed")
      .get(),
  ]);

  if (!examSnap.exists || !keySnap.exists) {
    throw new Error("Exam paper or protected answer key missing.");
  }

  const exam = examSnap.data() as ExamRecord;
  const rawKeys = (keySnap.data() as { keys: Record<string, ProtectedAnswerKey> }).keys;
  const keyMap = new Map<string, ProtectedAnswerKey>(Object.entries(rawKeys));

  const gradedAt = new Date().toISOString();
  const { breakdown, outcomes } = scoreExamDeterministic({
    questions: exam.questions,
    answerKeys: keyMap,
    responses: params.confirmedAnswers,
    gradedAt,
  });

  // Determine Personal Best
  let previousBest = -Infinity;
  for (const doc of prevCompletedSnap.docs) {
    const record = doc.data() as ExamAttemptRecord;
    const s = record.paperMode === "revision" ? undefined : record.scoreBreakdown?.totalScore;
    if (typeof s === "number" && s > previousBest) previousBest = s;
  }
  const isPersonalBest = exam.paperMode !== "revision" && breakdown.totalScore > previousBest;

  const xpEventExam = buildXPEvent({
    studentId: params.studentId,
    action: "fullExamCompletion",
    idempotencyKey: `exam_complete_${attempt.id}`,
    metadata: { score: breakdown.totalScore, examId: exam.id },
  });

  let xpAwarded = xpEventExam.xp;
  const xpEventsToWrite = [xpEventExam];
  if (isPersonalBest) {
    const pbEvent = buildXPEvent({
      studentId: params.studentId,
      action: "personalBest",
      idempotencyKey: `exam_pb_${attempt.id}`,
      metadata: { score: breakdown.totalScore },
    });
    xpAwarded += pbEvent.xp;
    xpEventsToWrite.push(pbEvent);
  }

  // Atomically mark attempt completed + award XP + update user totals (reading fresh user inside tx)
  await db.runTransaction(async (tx) => {
    const [freshAttSnap, freshUserSnap] = await Promise.all([
      tx.get(attRef),
      tx.get(db.collection("users").doc(params.studentId)),
    ]);
    const freshAtt = freshAttSnap.data() as ExamAttemptRecord;
    if (freshAtt.status === "completed") {
      throw new Error("Attempt already finalized.");
    }
    if (freshAtt.status !== "review_required" || freshAtt.omrUploadIds?.[0] !== params.reviewedUploadId) {
      throw new Error(`Invalid state '${freshAtt.status}' during scoring finalization.`);
    }

    const freshUser = freshUserSnap.data() as UserProfile;
    const txTotalXp = (freshUser.totalXp || 0) + xpAwarded;
    const txLevelInfo = calculateLevelProgress(txTotalXp);

    tx.update(attRef, {
      status: "completed",
      responses: params.confirmedAnswers,
      scoreBreakdown: breakdown,
      questionScores: Object.fromEntries(outcomes.map(({ questionNumber, outcome, marksDelta }) => [questionNumber, { outcome, marks: marksDelta }])),
      xpAwarded,
      personalBest: isPersonalBest,
      teachingStatus: outcomes.every((outcome) => outcome.outcome === "correct") ? "completed" : "partial",
      updatedAt: gradedAt,
    });

    if (outcomes.some((outcome) => outcome.outcome !== "correct")) {
      tx.set(db.collection("examTeachingJobs").doc(attempt.id), {
        attemptId: attempt.id, studentId: params.studentId, status: "pending", nextAttemptAt: Date.now(),
        createdAt: gradedAt,
      });
    }

    for (const ev of xpEventsToWrite) {
      tx.set(db.collection("xpEvents").doc(ev.id), ev);
    }

    tx.update(db.collection("users").doc(params.studentId), {
      totalXp: txTotalXp,
      level: txLevelInfo.level,
      updatedAt: gradedAt,
    });
  });

  // Update Mistake Notebook, Revision Tasks, Mastery Stats & Daily Stats
  const batch = db.batch();

  const chapterAgg = new Map<string, { correct: number; total: number; subject: string; name: string }>();

  const incorrectMistakeOutcomes = outcomes.filter(
    (o) => o.outcome === "incorrect" || o.outcome === "multiple_marked"
  );
  const existingMistakeMap = new Map<string, MistakeRecord>();
  for (let i = 0; i < incorrectMistakeOutcomes.length; i += 30) {
    const slice = incorrectMistakeOutcomes.slice(i, i + 30);
    if (slice.length === 0) continue;
    const refs = slice.map((o) =>
      db.collection("mistakeRecords").doc(`${params.studentId}_${o.questionId}`)
    );
    const snaps = await db.getAll(...refs);
    for (const s of snaps) {
      if (s.exists) existingMistakeMap.set(s.id, s.data() as MistakeRecord);
    }
  }

  for (const out of outcomes) {
    const ch = chapterAgg.get(out.chapterId) ?? {
      correct: 0,
      total: 0,
      subject: out.subject,
      name: out.chapterName,
    };
    ch.total += 1;
    if (out.outcome === "correct") ch.correct += 1;
    chapterAgg.set(out.chapterId, ch);

    if (out.outcome !== "correct") {
      const q = exam.questions.find((item) => item.id === out.questionId)!;
      const key = keyMap.get(out.questionId)!;
      const selectedOpt = out.selectedOptions.length === 1 ? out.selectedOptions[0] : null;

      if (out.outcome === "incorrect" || out.outcome === "multiple_marked") {
        const mistakeId = `${params.studentId}_${out.questionId}`;
        const mistakeDoc = buildMergedMistakeRecord({
          studentId: params.studentId,
          question: q,
          answerKey: key,
          selectedOption: selectedOpt,
          attemptedAt: gradedAt,
          source: "exam",
          existing: existingMistakeMap.get(mistakeId),
        });
        batch.set(db.collection("mistakeRecords").doc(mistakeId), mistakeDoc);

        const nextRev = computeNextRevisionSchedule({
          currentIntervalDays: 1,
          isCorrect: false,
          repeatCount: mistakeDoc.repeatCount,
        });
        const revId = `${params.studentId}_rev_${out.questionId}`;
        batch.set(
          db.collection("revisionTasks").doc(revId),
          {
            id: revId,
            studentId: params.studentId,
            questionId: out.questionId,
            chapterId: out.chapterId,
            chapterName: out.chapterName,
            subject: out.subject,
            topic: q.topic,
            intervalDays: nextRev.nextIntervalDays,
            dueAt: nextRev.nextRevisionAt,
            status: "pending",
          },
          { merge: true }
        );
      }
    }
  }

  for (const [chapterId, agg] of chapterAgg.entries()) {
    const masteryId = `${params.studentId}_${chapterId}`;
    const masteryRef = db.collection("masteryStats").doc(masteryId);
    const snap = await masteryRef.get();
    const prev = snap.exists
      ? (snap.data() as { totalAttempted: number; totalCorrect: number })
      : { totalAttempted: 0, totalCorrect: 0 };
    const totalAttempted = prev.totalAttempted + agg.total;
    const totalCorrect = prev.totalCorrect + agg.correct;
    const masteryPercent = computeChapterMastery({ totalAttempted, totalCorrect });

    batch.set(
      masteryRef,
      {
        id: masteryId,
        studentId: params.studentId,
        chapterId,
        chapterName: agg.name,
        subject: agg.subject,
        totalAttempted,
        totalCorrect,
        masteryPercent,
        updatedAt: gradedAt,
      },
      { merge: true }
    );
  }

  const dailyRef = db.collection("dailyStats").doc(`${params.studentId}_${attempt.assignedDate}`);
  const dailySnap = await dailyRef.get();
  const prevDaily = dailySnap.exists
    ? (dailySnap.data() as {
        questionsAnswered?: number;
        correctAnswers?: number;
        studySecondsObserved?: number;
        xpEarned?: number;
      })
    : {};

  batch.set(
    dailyRef,
    {
      id: `${params.studentId}_${attempt.assignedDate}`,
      studentId: params.studentId,
      dateKey: attempt.assignedDate,
      examScore: breakdown.totalScore,
      questionsAnswered:
        (prevDaily.questionsAnswered || 0) + breakdown.correctCount + breakdown.incorrectCount,
      correctAnswers: (prevDaily.correctAnswers || 0) + breakdown.correctCount,
      studySecondsObserved:
        (prevDaily.studySecondsObserved || 0) + (attempt.durationSecondsObserved || 0),
      xpEarned: (prevDaily.xpEarned || 0) + xpAwarded,
      updatedAt: gradedAt,
    },
    { merge: true }
  );

  await batch.commit();

  const assignedIst = getISTParts(new Date(`${attempt.assignedDate}T06:00:00Z`));
  const syncResult = await syncStudentProgress({
    studentId: params.studentId,
    examBreakdown: breakdown,
    isSundayExam: assignedIst.dayOfWeek === 0,
    isPersonalBest,
  });

  return { breakdown, xpAwarded, isPersonalBest, newBadges: syncResult.newBadges };
}
