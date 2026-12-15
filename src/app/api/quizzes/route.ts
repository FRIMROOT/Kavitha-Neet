import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import type { Query } from "firebase-admin/firestore";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { getChapterById, NEET_SYLLABUS } from "@/config/syllabus";
import { generateAndValidateQuestionBatch } from "@/lib/ai/exam/question-factory";
import { buildMergedMistakeRecord, computeChapterMastery } from "@/lib/revision/spaced-repetition";
import { getISTParts } from "@/lib/scheduling/ist-clock";
import { scorePracticeAnswers } from "@/lib/scoring/scoring-engine";
import type { AnswerCounts, SavedQuizAttempt } from "@/lib/student/attempt-history";
import { chooseAdaptiveTrainingLevel, type PracticeOutcome } from "@/lib/scoring/adaptive-practice";
import { stageNewConceptEvidence } from "@/lib/scoring/concept-mastery";
import { QuestionExposure, questionExposureMarker, readQuestionExposure, readReservedQuestionExposure } from "@/lib/questions/question-exposure";
import { buildXPEvent, calculateLevelProgress } from "@/lib/xp/xp-engine";
import { syncStudentProgress } from "@/lib/xp/progress-sync";
import { StartQuizRequestSchema, SubmitQuizRequestSchema } from "@/schemas/api-schemas";
import type {
  MistakeRecord,
  ProtectedAnswerKey,
  SanitizedQuestion,
  SubjectName,
  TrainingLevel,
  UserProfile,
} from "@/types/domain";

type QuizAnswer = { questionId: string; selectedOption: number | null };
type QuizAttemptForScoring = SavedQuizAttempt & { questionIds: string[] };

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = StartQuizRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid quiz configuration", issues: parsed.error.issues }, { status: 400 });
  }

  const db = getAdminDb();
  const ist = getISTParts();
  const { mode, questionCount, subject, chapterId, topicId, difficulty, trainingLevel, adaptive, freshGenerate } = parsed.data;
  const chapterMeta = chapterId ? getChapterById(chapterId) : undefined;
  if (topicId && (mode !== "chapter_test" || !chapterMeta?.officialTopics?.some((topic) => topic.id === topicId))) {
    return NextResponse.json({ error: "Select a valid topic in the requested chapter." }, { status: 400 });
  }

  const marker = questionExposureMarker(db, auth.user.uid);
  const revision = Number((await marker.get()).data()?.revision ?? 0);

  const [prevQuizzes, prevExams] = mode === "mistakes" ? [[], []] : await Promise.all([
    db.collection("quizAttempts").where("studentId", "==", auth.user.uid).get().then((snapshot) => snapshot.docs.map((doc) => doc.data())),
    db.collection("examAttempts").where("studentId", "==", auth.user.uid).select("examId", "status", "startedAt", "assignedQuestionIds").get()
      .then((snapshot) => snapshot.docs.map((doc) => doc.data())),
  ]);
  const effectiveSubject = chapterMeta?.subject ?? subject ?? "Mixed";
  const useAdaptive = Boolean(adaptive && !trainingLevel && (mode === "daily_quiz" || mode === "chapter_test" || mode === "subject_test" || mode === "quick_test"));
  let targetLevel = trainingLevel;
  if (useAdaptive) {
    const relevant = (prevQuizzes as Array<PracticeOutcome & {
      subject?: string; chapterId?: string | null; topicId?: string | null; mode?: string;
    }>).filter((quiz) => (quiz.subject ?? "Mixed") === effectiveSubject && (quiz.chapterId ?? null) === (chapterId ?? null) &&
      (quiz.topicId ?? null) === (topicId ?? null) && quiz.mode === mode);
    targetLevel = chooseAdaptiveTrainingLevel(relevant);
  }
  const [seen, reserved] = mode === "mistakes" ? [new QuestionExposure(), new QuestionExposure()] : await Promise.all([
    readQuestionExposure(db, prevQuizzes, prevExams),
    readReservedQuestionExposure(db, ist.dateKey),
  ]);

  let questions: SanitizedQuestion[] = [];
  let fallbackNotice: string | null = null;

  if (mode === "mistakes") {
    const mSnap = await db
      .collection("mistakeRecords")
      .where("studentId", "==", auth.user.uid)
      .where("status", "in", ["new_mistake", "needs_revision", "due_for_review"])
      .limit(questionCount)
      .get();
    const mQIds = mSnap.docs.map((d) => (d.data() as MistakeRecord).questionId);
    if (mQIds.length > 0) {
      const qSnaps = await db.getAll(...mQIds.map((id) => db.collection("questions").doc(id)));
      questions = qSnaps
        .filter((s) => s.exists && (s.data() as SanitizedQuestion).validationStatus === "auto_accepted")
        .map((s) => s.data() as SanitizedQuestion);
    }
    if (questions.length === 0) {
      return NextResponse.json(
        { error: "No active mistakes in your Mistake Notebook yet. Complete a quiz or mock exam first." },
        { status: 404 }
      );
    }
  }

  let weakChapterIds: string[] = [];
  if (questions.length === 0 && mode === "weak_topics") {
    const mSnap = await db
      .collection("masteryStats")
      .where("studentId", "==", auth.user.uid)
      .get();
    weakChapterIds = mSnap.docs
      .map((d) => d.data() as { chapterId: string; masteryPercent: number })
      .filter((c) => c.masteryPercent < 65)
      .sort((a, b) => a.masteryPercent - b.masteryPercent)
      .slice(0, 5)
      .map((c) => c.chapterId);
  }

  const shuffleList = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  if (questions.length === 0) {
    if (mode === "daily_quiz" && effectiveSubject === "Mixed" && !chapterId && !topicId && useAdaptive) {
      const preview = await db.collection("dailyQuizPreviews").doc(`${auth.user.uid}_${ist.dateKey}`).get();
      const data = preview.data() as { status: string; level: TrainingLevel; questionIds: string[] } | undefined;
      const ids = data?.questionIds;
      if (data?.status === "ready" && data.level === targetLevel && ids && ids.length >= questionCount) {
        const docs = await db.getAll(...ids.map((id) => db.collection("questions").doc(id)));
        const current = docs.flatMap((doc) => {
          const item = doc.data() as SanitizedQuestion | undefined;
          return item && item.validationStatus === "auto_accepted" && item.estimatedTrainingLevel === targetLevel &&
            !seen.has(item, true) && !reserved.has(item) && !("correctOption" in item) && !("explanation" in item) ? [item] : [];
        });
        if (current.length >= questionCount) questions = current.slice(0, questionCount);
      }
    }
  }

  if (questions.length === 0) {
    const buildQuery = (includePyqFilter: boolean, level = targetLevel): Query => {
      let q: Query = db
        .collection("questions")
        .where("validationStatus", "==", "auto_accepted");

      if (chapterId) {
        q = q.where("chapterId", "==", chapterId);
      } else if (weakChapterIds.length > 0) {
        q = q.where("chapterId", "in", weakChapterIds);
      } else if (effectiveSubject && effectiveSubject !== "Mixed") {
        q = q.where("subject", "==", effectiveSubject);
      }

      if (includePyqFilter && mode === "pyq_practice") {
        q = q.where("sourceType", "==", "pyq");
      }

      if (topicId) q = q.where("topicId", "==", topicId);

      if (level) {
        q = q.where("estimatedTrainingLevel", "==", level);
      } else if (difficulty && difficulty !== "mixed") {
        q = q.where("difficulty", "==", difficulty);
      }
      return q;
    };

    const freshFrom = async (query: Query, count = questionCount, blocked?: QuestionExposure) => {
      const pageSize = Math.max(20, count * 2);
      const minimumTracks = chapterId || effectiveSubject !== "Mixed" ? 1 : Math.min(count, 4);
      let pageQuery = query.limit(pageSize);
      const available: SanitizedQuestion[] = [];
      const inSet = new QuestionExposure();
      const tracks = new Set<string>();
      let pages = 0;
      for (;;) {
        const page = await pageQuery.get();
        pages++;
        for (const item of shuffleList(page.docs.map((doc) => doc.data() as SanitizedQuestion))) {
          if (seen.has(item, true) || reserved.has(item) || blocked?.has(item, true) || inSet.has(item, true)) continue;
          available.push(item);
          inSet.add(item);
          tracks.add(item.subject);
        }
        if (page.size < pageSize ||
            (available.length >= count && (tracks.size >= minimumTracks || pages >= 2))) return available;
        pageQuery = query.startAfter(page.docs[page.docs.length - 1]).limit(pageSize);
      }
    };

    let activeQuery = buildQuery(true);
    let unseenPool = await freshFrom(activeQuery);
    // If PYQ-tagged items are unavailable, fall back cleanly to validated NEET questions
    if (mode === "pyq_practice" && unseenPool.length === 0) {
      fallbackNotice =
        "Fresh past-paper questions are unavailable for this selection. This set uses original NEET practice questions.";
      activeQuery = buildQuery(false);
      unseenPool = await freshFrom(activeQuery);
    }

    const takeBalanced = (pool: SanitizedQuestion[], count: number): SanitizedQuestion[] => {
      if (chapterId || effectiveSubject !== "Mixed") return pool.slice(0, count);
      const bySubj = new Map<string, SanitizedQuestion[]>();
      for (const item of pool) {
        const list = bySubj.get(item.subject) ?? [];
        list.push(item);
        bySubj.set(item.subject, list);
      }
      const queues = Array.from(bySubj.values());
      const balanced: SanitizedQuestion[] = [];
      let moved = true;
      while (balanced.length < count && moved) {
        moved = false;
        for (const list of queues) {
          const next = list.shift();
          if (next && balanced.length < count) {
            balanced.push(next);
            moved = true;
          }
        }
      }
      return balanced;
    };

    questions = takeBalanced(unseenPool, questionCount);
    if (useAdaptive && targetLevel && questions.length < questionCount) {
      // Prefer easier material and allow at most one level above the student's target.
      const fallbackLevels: TrainingLevel[] = [];
      for (let level = targetLevel - 1; level >= 1; level--) fallbackLevels.push(level as TrainingLevel);
      if (targetLevel < 5) fallbackLevels.push((targetLevel + 1) as TrainingLevel);
      const selected = new QuestionExposure();
      for (const question of questions) selected.add(question);
      for (const level of fallbackLevels) {
        const remaining = questionCount - questions.length;
        if (!remaining) break;
        const pool = await freshFrom(buildQuery(true, level), remaining, selected);
        for (const question of takeBalanced(pool, remaining)) {
          questions.push(question);
          selected.add(question);
        }
      }
    }

    // Start with existing validated questions whenever this selection has any.
    if (freshGenerate !== false && questions.length === 0) {
      const candidateChapters = chapterMeta ? [chapterMeta] : NEET_SYLLABUS.filter((chapter) =>
        effectiveSubject === "Mixed" || chapter.subject === effectiveSubject,
      );
      const targetChapter = (weakChapterIds[0] ? getChapterById(weakChapterIds[0]) : undefined) ??
        candidateChapters[Math.floor(Math.random() * candidateChapters.length)] ?? NEET_SYLLABUS[0];
      try {
        await generateAndValidateQuestionBatch({
          engine: "learning",
          chapter: targetChapter,
          count: Math.min(12, questionCount + 2),
          difficultyMix: difficulty && difficulty !== "mixed" ? difficulty : undefined,
          trainingLevel: targetLevel,
          topicId,
          interactive: true,
          publishAcceptedOnly: true,
        });
        questions = takeBalanced(await freshFrom(activeQuery), questionCount);
      } catch {
        // Use the empty-inventory response when generation is unavailable.
      }
    }
  }

  if (questions.length === 0) {
    return NextResponse.json(
      {
        error: "There are no fresh questions for this selection yet. Try another topic or ask AI Teacher to work through this topic with you.",
      },
      { status: 404 }
    );
  }

  const quizId = `quiz_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  const assigned = await db.runTransaction(async (tx) => {
    const latest = await tx.get(marker);
    const currentRevision = Number(latest.data()?.revision ?? 0);
    if (mode !== "mistakes" && currentRevision !== revision) return null;
    if (mode !== "mistakes") await tx.get(db.collection("examAssemblyState").doc("papers"));
    const pendingPapers = mode === "mistakes" ? null : await readReservedQuestionExposure(db, ist.dateKey, tx);
    const eligible = questions.filter((question) => !pendingPapers?.has(question));
    if (eligible.length === 0) return null;
    const questionIds = eligible.map((q) => q.id);
    const levels = new Set(eligible.map((q) => q.estimatedTrainingLevel));
    const practiceLevel = useAdaptive && levels.size === 1 ? eligible[0].estimatedTrainingLevel : undefined;
    tx.set(db.collection("quizAttempts").doc(quizId), {
      id: quizId,
      studentId: auth.user.uid,
      mode,
      subject: effectiveSubject,
      chapterId: chapterId ?? null,
      topicId: topicId ?? null,
      trainingLevel: (useAdaptive ? practiceLevel : targetLevel) ?? null,
      questionIds,
      questionHistory: eligible.map(({ id, chapterId, fingerprint, stem }) => ({ id, chapterId, fingerprint: fingerprint ?? "", stem })),
      status: "in_progress",
      startedAt: now,
      completedAt: null,
    });
    tx.set(marker, { revision: currentRevision + 1 });
    if (mode === "daily_quiz" && (!subject || subject === "Mixed") && !chapterId) {
      tx.set(db.collection("dailyQuizzes").doc(ist.dateKey), {
        id: ist.dateKey, dateKey: ist.dateKey, questionIds, createdAt: now,
      }, { merge: true });
    }
    return { eligible, practiceLevel };
  });
  if (!assigned) {
    return NextResponse.json({ error: "Question availability just changed. Start practice again for a fresh set." }, { status: 409 });
  }
  if (useAdaptive && targetLevel) {
    const mix = new Map<TrainingLevel, number>();
    for (const { estimatedTrainingLevel: level } of assigned.eligible) {
      if (level) mix.set(level, (mix.get(level) ?? 0) + 1);
    }
    if (mix.size > 1) {
      const breakdown = [...mix].map(([level, count]) => `${count} at L${level}`).join(", ");
      fallbackNotice = `This adaptive set mixes levels based on fresh availability (${breakdown}).`;
    } else if (assigned.practiceLevel && assigned.practiceLevel !== targetLevel) {
      fallbackNotice = `Fresh L${targetLevel} questions are unavailable for this selection. Practice at L${assigned.practiceLevel} is available today.`;
    }
  }
  if (mode !== "mistakes" && assigned.eligible.length < questionCount) {
    const count = assigned.eligible.length;
    fallbackNotice = [fallbackNotice, `This set has ${count} fresh ${count === 1 ? "question" : "questions"}.`].filter(Boolean).join(" ");
  }

  return NextResponse.json({
    quizId,
    mode,
    questions: assigned.eligible,
    ...(assigned.practiceLevel ? { practiceLevel: assigned.practiceLevel } : {}),
    ...(fallbackNotice ? { fallbackNotice } : {}),
  });
}

export async function PUT(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = SubmitQuizRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid submission", issues: parsed.error.issues }, { status: 400 });
  }

  const db = getAdminDb();
  const quizRef = db.collection("quizAttempts").doc(parsed.data.quizId);
  const quizSnap = await quizRef.get();
  if (!quizSnap.exists) {
    return NextResponse.json({ error: "Quiz not found." }, { status: 404 });
  }

  const quizData = quizSnap.data() as QuizAttemptForScoring;
  if (quizData.studentId !== auth.user.uid) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  // Validate submitted answers belong strictly and uniquely to this quiz's assigned questionIds
  const assignedSet = new Set(quizData.questionIds || []);
  const submitted = new Map<string, number | null>();
  for (const ans of parsed.data.answers) {
    if (!assignedSet.has(ans.questionId) || submitted.has(ans.questionId)) {
      return NextResponse.json(
        { error: "Submitted answers contain invalid or duplicate question IDs." },
        { status: 400 }
      );
    }
    submitted.set(ans.questionId, ans.selectedOption);
  }

  const qIds = [...assignedSet];
  if (!qIds.length) return NextResponse.json({ error: "This practice set has no assigned questions." }, { status: 409 });
  const gradedAnswers = qIds.map((questionId) => ({ questionId, selectedOption: submitted.get(questionId) ?? null }));
  const snapshots = await db.getAll(
    ...qIds.map((id) => db.collection("questions").doc(id)),
    ...qIds.map((id) => db.collection("questionAnswerKeys").doc(id)),
  );

  const qMap = new Map<string, SanitizedQuestion>();
  for (const s of snapshots.slice(0, qIds.length)) if (s.exists) qMap.set(s.id, s.data() as SanitizedQuestion);
  const keyMap = new Map<string, ProtectedAnswerKey>();
  for (const s of snapshots.slice(qIds.length)) if (s.exists) keyMap.set(s.id, s.data() as ProtectedAnswerKey);

  const scoringInput = [];
  for (const answer of gradedAnswers) {
    const correctOption = keyMap.get(answer.questionId)?.correctOption;
    if (!qMap.has(answer.questionId) || !correctOption || ![1, 2, 3, 4].includes(correctOption)) {
      return NextResponse.json({ error: "A question in this practice set could not be scored. Start a fresh set." }, { status: 409 });
    }
    scoringInput.push({ selectedOption: answer.selectedOption, correctOption });
  }
  const summary = scorePracticeAnswers(scoringInput);
  const respond = (
    answers: QuizAnswer[],
    savedSummary: ReturnType<typeof scorePracticeAnswers>,
    xpAwarded: number,
    newBadges: string[] = [],
  ) => NextResponse.json({
    summary: savedSummary, xpAwarded, newBadges, teachings: [],
    review: answers.map((answer) => {
      const key = keyMap.get(answer.questionId);
      return {
        question: qMap.get(answer.questionId),
        selectedOption: answer.selectedOption,
        correctOption: key?.correctOption,
        explanation: key?.explanation,
        isCorrect: answer.selectedOption === key?.correctOption,
      };
    }),
  });
  const respondFromStored = (stored: QuizAttemptForScoring) => stored.answers && stored.summary
    ? respond(stored.answers, stored.summary, stored.xpAwarded ?? 0)
    : NextResponse.json({ error: "Quiz already submitted." }, { status: 400 });
  if (quizData.status === "completed") return respondFromStored(quizData);

  const now = new Date().toISOString();
  const ist = getISTParts();

  const xpAction =
    quizData.mode === "daily_quiz"
      ? "dailyQuizCompletion"
      : quizData.mode === "chapter_test"
        ? "chapterTestCompletion"
        : "quickTestCompletion";

  const completionXp = buildXPEvent({
    studentId: auth.user.uid,
    action: xpAction,
    idempotencyKey: `quiz_done_${parsed.data.quizId}`,
  });
  const accuracyXp = buildXPEvent({
    studentId: auth.user.uid,
    action: "correctPracticeAnswer",
    multiplier: summary.correct,
    idempotencyKey: `quiz_correct_${parsed.data.quizId}`,
  });
  const totalXpEarned = completionXp.xp + accuracyXp.xp;
  const userRef = db.collection("users").doc(auth.user.uid);

  const chapterAgg = new Map<string, { subject: string; chapterName: string; attempted: number; correct: number }>();
  const bySubject: Partial<Record<SubjectName, AnswerCounts>> = {};
  const wrongAnswers: QuizAnswer[] = [];
  for (const answer of gradedAnswers) {
    const question = qMap.get(answer.questionId)!;
    const isCorrect = answer.selectedOption === keyMap.get(answer.questionId)!.correctOption;
    const counts = bySubject[question.subject] ??= { correct: 0, incorrect: 0, unanswered: 0 };
    if (answer.selectedOption === null) {
      counts.unanswered++;
      continue;
    }
    counts[isCorrect ? "correct" : "incorrect"]++;
    const chapter = chapterAgg.get(question.chapterId) ?? {
      subject: question.subject, chapterName: question.chapterName, attempted: 0, correct: 0,
    };
    chapter.attempted++;
    chapter.correct += Number(isCorrect);
    chapterAgg.set(question.chapterId, chapter);
    if (!isCorrect) wrongAnswers.push(answer);
  }

  const studentId = auth.user.uid;
  const dailyRef = db.collection("dailyStats").doc(`${studentId}_${ist.dateKey}`);
  const chapters = [...chapterAgg.entries()];
  const masteryRefs = chapters.map(([chapterId]) => db.collection("masteryStats").doc(`${studentId}_${chapterId}`));
  const mistakeRefs = wrongAnswers.map(({ questionId }) => db.collection("mistakeRecords").doc(`${studentId}_${questionId}`));

  // Keep progress records and the score in one transaction so a retry cannot award XP or count answers twice.
  const earlierResult = await db.runTransaction(async (tx) => {
    const [freshQuiz, freshUser, daily, ...progress] = await tx.getAll(
      quizRef, userRef, dailyRef, ...masteryRefs, ...mistakeRefs,
    );
    const saved = freshQuiz.data() as QuizAttemptForScoring;
    if (saved.status === "completed") return saved;

    await stageNewConceptEvidence(db, tx, studentId, now, gradedAnswers.flatMap((answer) => {
      if (answer.selectedOption === null) return [];
      return [{ question: qMap.get(answer.questionId)!, correct: answer.selectedOption === keyMap.get(answer.questionId)!.correctOption }];
    }));

    wrongAnswers.forEach((answer, index) => {
      const previous = progress[masteryRefs.length + index].data() as MistakeRecord | undefined;
      tx.set(mistakeRefs[index], buildMergedMistakeRecord({
        studentId,
        question: qMap.get(answer.questionId)!,
        answerKey: keyMap.get(answer.questionId)!,
        selectedOption: answer.selectedOption,
        attemptedAt: now,
        source: "quiz",
        existing: previous,
      }));
    });

    chapters.forEach(([chapterId, chapter], index) => {
      const previous = progress[index].data() as { totalAttempted?: number; totalCorrect?: number } | undefined;
      const totalAttempted = (previous?.totalAttempted ?? 0) + chapter.attempted;
      const totalCorrect = (previous?.totalCorrect ?? 0) + chapter.correct;
      tx.set(masteryRefs[index], {
        id: masteryRefs[index].id,
        studentId, chapterId, subject: chapter.subject, chapterName: chapter.chapterName,
        totalAttempted, totalCorrect,
        masteryPercent: computeChapterMastery({ totalAttempted, totalCorrect }),
        updatedAt: now,
      }, { merge: true });
    });

    const previous = daily.data() as {
      questionsAnswered?: number; correctAnswers?: number; studySecondsObserved?: number; xpEarned?: number;
    } | undefined;
    tx.set(dailyRef, {
      id: dailyRef.id, studentId, dateKey: ist.dateKey,
      questionsAnswered: (previous?.questionsAnswered ?? 0) + summary.correct + summary.incorrect,
      correctAnswers: (previous?.correctAnswers ?? 0) + summary.correct,
      studySecondsObserved: (previous?.studySecondsObserved ?? 0) + parsed.data.durationSecondsObserved,
      xpEarned: (previous?.xpEarned ?? 0) + totalXpEarned,
      updatedAt: now,
    }, { merge: true });

    const newTotalXp = ((freshUser.data() as UserProfile).totalXp || 0) + totalXpEarned;
    tx.update(quizRef, {
      status: "completed", answers: gradedAnswers, summary, bySubject, xpAwarded: totalXpEarned,
      durationSecondsObserved: parsed.data.durationSecondsObserved, completedAt: now,
    });
    tx.set(db.collection("quizGrading").doc(quizRef.id), { keys: Object.fromEntries(gradedAnswers.map(({ questionId }) => {
      const key = keyMap.get(questionId)!;
      return [questionId, { questionVersion: key.questionVersion, correctOption: key.correctOption, explanation: key.explanation }];
    })) });
    tx.set(db.collection("xpEvents").doc(completionXp.id), completionXp);
    tx.set(db.collection("xpEvents").doc(accuracyXp.id), accuracyXp);
    tx.update(userRef, { totalXp: newTotalXp, level: calculateLevelProgress(newTotalXp).level, updatedAt: now });
    return null;
  });
  if (earlierResult) return respondFromStored(earlierResult);

  const { newBadges } = await syncStudentProgress({
    studentId,
    quizSummary: { totalQuestions: gradedAnswers.length, accuracyPercent: summary.accuracyPercent },
  }).catch((error: unknown) => {
    console.error("Progress sync after quiz submission failed.", error instanceof Error ? error.name : "Unknown error");
    return { newBadges: [] };
  });
  return respond(gradedAnswers, summary, totalXpEarned, newBadges);
}
