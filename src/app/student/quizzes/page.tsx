"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Clock, Play, Sparkles, Zap } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { LoadingScreen } from "@/components/layout/loading-screen";
import {
  startPracticeSession,
  type PracticeQuizMode,
} from "@/components/practice/practice-session-api";
import { PracticeTestRunner } from "@/components/practice/practice-test-runner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-primitives";
import { NEET_SYLLABUS } from "@/config/syllabus";
import { TRAINING_LEVEL_NAMES } from "@/lib/scoring/difficulty-calibration";
import type { SanitizedQuestion, SubjectName, TrainingLevel } from "@/types/domain";

const MODES: Array<{ value: PracticeQuizMode; label: string; defaultCount: number }> = [
  { value: "daily_quiz", label: "Daily Quiz", defaultCount: 10 },
  { value: "quick_test", label: "Quick Test", defaultCount: 5 },
  { value: "subject_test", label: "Subject Test", defaultCount: 10 },
  { value: "chapter_test", label: "Chapter Test", defaultCount: 5 },
  { value: "pyq_practice", label: "PYQ Practice", defaultCount: 10 },
  { value: "weak_topics", label: "Weak Topics", defaultCount: 10 },
  { value: "mistakes", label: "Mistake Review", defaultCount: 5 },
];

const SUBJECT_OPTIONS: Array<{ value: SubjectName | "Mixed"; label: string }> = [
  { value: "Mixed", label: "Mixed Subjects" },
  { value: "Physics", label: "Physics" },
  { value: "Chemistry", label: "Chemistry" },
  { value: "Botany", label: "Botany" },
  { value: "Zoology", label: "Zoology" },
];

function QuizzesContent() {
  const searchParams = useSearchParams();
  const { getIdToken } = useAuth();

  const initialMode = (searchParams.get("mode") as PracticeQuizMode | null) ?? "daily_quiz";
  const validInitialMode = MODES.some((m) => m.value === initialMode) ? initialMode : "daily_quiz";

  const initialSubjectParam = searchParams.get("subject") as SubjectName | "Mixed" | null;
  const initialChapterId = searchParams.get("chapterId") ?? "";

  const [mode, setMode] = useState<PracticeQuizMode>(validInitialMode);
  const [questionCount, setQuestionCount] = useState<number>(
    MODES.find((m) => m.value === validInitialMode)?.defaultCount ?? 10
  );
  const [subject, setSubject] = useState<SubjectName | "Mixed">(
    initialSubjectParam && SUBJECT_OPTIONS.some((s) => s.value === initialSubjectParam)
      ? initialSubjectParam
      : "Mixed"
  );
  const [chapterId, setChapterId] = useState<string>(initialChapterId);
  const [difficultyChoice, setDifficultyChoice] = useState<TrainingLevel | "adaptive" | undefined>("adaptive");

  const [starting, setStarting] = useState(false);
  const supportsAdaptive = mode === "daily_quiz" || mode === "quick_test" || mode === "subject_test" || mode === "chapter_test";
  const untimed = mode === "mistakes" || (mode !== "daily_quiz" && supportsAdaptive && difficultyChoice === "adaptive");
  const [error, setError] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<{
    quizId: string;
    title: string;
    questions: SanitizedQuestion[];
    fallbackNotice?: string;
    untimed: boolean;
  } | null>(null);

  const filteredChapters = useMemo(() => {
    if (subject === "Mixed") return NEET_SYLLABUS;
    return NEET_SYLLABUS.filter((ch) => ch.subject === subject);
  }, [subject]);

  const effectiveChapterId = useMemo(() => {
    if (filteredChapters.some((ch) => ch.id === chapterId)) {
      return chapterId;
    }
    return filteredChapters[0]?.id ?? "";
  }, [chapterId, filteredChapters]);

  const handleModeChange = (nextMode: PracticeQuizMode) => {
    setMode(nextMode);
    const meta = MODES.find((m) => m.value === nextMode);
    if (meta) {
      setQuestionCount(meta.defaultCount);
    }
    setError(null);
  };

  const launchSession = useCallback(async () => {
    setStarting(true);
    setError(null);
    try {
      const selectedChapter =
        mode === "chapter_test"
          ? NEET_SYLLABUS.find((ch) => ch.id === effectiveChapterId) ?? filteredChapters[0]
          : undefined;

      const data = await startPracticeSession(getIdToken, {
        mode,
        questionCount,
        subject: selectedChapter ? selectedChapter.subject : subject,
        ...(selectedChapter ? { chapterId: selectedChapter.id } : {}),
        ...(difficultyChoice === "adaptive" && supportsAdaptive ? { adaptive: true } : {}),
        ...(mode !== "mistakes" && typeof difficultyChoice === "number" ? { trainingLevel: difficultyChoice } : {}),
        freshGenerate: mode !== "mistakes",
      });

      const modeLabel = MODES.find((m) => m.value === mode)?.label ?? "Practice Session";
      const sessionTitle = selectedChapter
        ? `${selectedChapter.name} Test`
        : subject !== "Mixed"
          ? `${subject} • ${modeLabel}`
          : modeLabel;

      setActiveSession({
        quizId: data.quizId,
        title: data.practiceLevel ? `${sessionTitle} · Adaptive L${data.practiceLevel}` : sessionTitle,
        questions: data.questions,
        fallbackNotice: data.fallbackNotice,
        untimed,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not prepare practice questions.");
    } finally {
      setStarting(false);
    }
  }, [difficultyChoice, effectiveChapterId, filteredChapters, getIdToken, mode, questionCount, subject, supportsAdaptive, untimed]);

  return (
    <AppShell>
      <div className="space-y-6">
        <PageHeader
          badge="NEET Practice"
          title="Daily Quiz & Practice Tests"
          description="Take a short practice set, check what you understood, and review your mistakes when you’re ready."
        />
        <Link href="/student/history?kind=quiz" className="inline-block text-sm font-semibold text-primary underline">Quiz history</Link>

        {error && (
          <div className="rounded-[18px] border border-error/40 bg-error/10 px-4 py-3 text-sm text-error flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {activeSession ? (
          <PracticeTestRunner
            quizId={activeSession.quizId}
            title={activeSession.title}
            questions={activeSession.questions}
            fallbackNotice={activeSession.fallbackNotice}
            secondsPerQuestion={activeSession.untimed ? null : 60}
            onBack={() => setActiveSession(null)}
            onNewSet={() => void launchSession()}
          />
        ) : (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2">
                  <Zap className="h-5 w-5 text-primary" />
                  Configure Practice Session
                </CardTitle>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                  <Clock className="h-3.5 w-3.5" />
                  {untimed ? "Untimed" : `${questionCount} min timer`}
                </span>
              </div>
              <CardDescription>
                {mode === "mistakes"
                  ? "Revisit the questions in your Mistake Notebook at your own pace."
                  : "Fresh sets can be shorter when fewer questions are available."}
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {MODES.map((m) => {
                  const active = mode === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => handleModeChange(m.value)}
                      className={`rounded-[16px] px-4 py-3 text-sm font-medium transition-all cursor-pointer border ${
                        active
                          ? "bg-primary text-white border-primary shadow-[0_8px_20px_-6px_rgba(108,68,217,0.65)]"
                          : "bg-secondary/35 text-foreground border-border hover:bg-secondary/60 hover:border-primary/35"
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="space-y-1.5 text-xs font-medium text-muted">
                  <span>Question Count</span>
                  <select
                    value={questionCount}
                    onChange={(e) => setQuestionCount(Number(e.target.value))}
                    className="h-10 w-full rounded-[14px] border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                  >
                    {[5, 10, 15, 20].map((count) => (
                      <option key={count} value={count}>
                        {count} questions{untimed ? "" : ` (${count} min)`}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5 text-xs font-medium text-muted">
                  <span>Subject</span>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value as SubjectName | "Mixed")}
                    className="h-10 w-full rounded-[14px] border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                  >
                    {SUBJECT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5 text-xs font-medium text-muted">
                  <span>Difficulty</span>
                  <select
                    value={mode === "mistakes" || (difficultyChoice === "adaptive" && !supportsAdaptive) ? "" : difficultyChoice ?? ""}
                    disabled={mode === "mistakes"}
                    onChange={(event) => {
                      const value = event.target.value;
                      setDifficultyChoice(value === "adaptive" ? value : value ? Number(value) as TrainingLevel : undefined);
                    }}
                    className="h-10 w-full rounded-[14px] border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                  >
                    <option value="">Mixed difficulty</option>
                    {supportsAdaptive && <option value="adaptive">Adaptive practice</option>}
                    {Object.entries(TRAINING_LEVEL_NAMES).map(([level, name]) => (
                      <option key={level} value={level}>L{level} · {name}</option>
                    ))}
                  </select>
                </label>
              </div>

              {mode === "chapter_test" && (
                <label className="block space-y-1.5 text-xs font-medium text-muted">
                  <span>Select Chapter</span>
                  <select
                    value={effectiveChapterId}
                    onChange={(e) => setChapterId(e.target.value)}
                    className="h-10 w-full rounded-[14px] border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                  >
                    {filteredChapters.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.subject} (Class {ch.classLevel}) — {ch.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button onClick={() => void launchSession()} disabled={starting} size="lg">
                  {starting ? (
                    <>
                      <Sparkles className="h-4 w-4 animate-spin" />
                      Preparing Questions...
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" />
                      Start Practice Session
                    </>
                  )}
                </Button>
                <span className="text-xs text-muted">
                  {untimed ? "Take your time and submit when you’re ready." : "One minute per question with +4 / −1 NEET marking."}
                </span>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  );
}

export default function QuizzesPage() {
  const router = useRouter();
  const { profile, loading: authLoading } = useAuth();

  useEffect(() => {
    if (!authLoading && !profile) {
      router.replace("/login");
    }
  }, [authLoading, profile, router]);

  if (authLoading || !profile) {
    return <LoadingScreen />;
  }

  return (
    <Suspense fallback={<LoadingScreen label="Loading your practice workspace…" />}>
      <QuizzesContent />
    </Suspense>
  );
}
