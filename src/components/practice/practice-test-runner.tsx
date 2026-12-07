"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpenText,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
  Sparkles,
  Trophy,
  XCircle,
} from "lucide-react";
import { QuestionDetails, QuestionOptionContent } from "@/components/questions/question-details";
import { useAuth } from "@/components/layout/auth-provider";
import { MathText } from "@/components/question-paper/math-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { SanitizedQuestion } from "@/types/domain";

export interface QuizReviewItem {
  question: SanitizedQuestion;
  selectedOption: number | null;
  correctOption: 1 | 2 | 3 | 4;
  explanation: string;
  isCorrect: boolean;
}

export interface QuizSubmissionResponse {
  summary: {
    correct: number;
    incorrect: number;
    unanswered: number;
    marks: number;
    maxMarks: number;
    accuracyPercent: number;
  };
  xpAwarded: number;
  newBadges?: string[];
  review: QuizReviewItem[];
}

interface PracticeTestRunnerProps {
  quizId: string;
  title: string;
  questions: SanitizedQuestion[];
  fallbackNotice?: string;
  secondsPerQuestion?: number | null;
  onBack: () => void;
  onNewSet?: () => void;
  onSubmitted?: (result: QuizSubmissionResponse) => void;
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function PracticeTestRunner(props: PracticeTestRunnerProps) {
  return <PracticeTestRunnerInner key={props.quizId} {...props} />;
}

function PracticeTestRunnerInner({
  quizId,
  title,
  questions,
  fallbackNotice,
  secondsPerQuestion = 60,
  onBack,
  onNewSet,
  onSubmitted,
}: PracticeTestRunnerProps) {
  const { getIdToken, refreshProfile } = useAuth();
  const totalDurationSeconds = useMemo(
    () => secondsPerQuestion === null ? 0 : Math.max(secondsPerQuestion, questions.length * secondsPerQuestion),
    [questions.length, secondsPerQuestion]
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number | null>>({});
  const [remainingSeconds, setRemainingSeconds] = useState(totalDurationSeconds);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<QuizSubmissionResponse | null>(null);
  const [timedOut, setTimedOut] = useState(false);

  const answersRef = useRef<Record<string, number | null>>({});
  const startedAt = useRef<number | null>(null);
  const submittedRef = useRef(false);
  const expiredRef = useRef(false);

  useEffect(() => {
    startedAt.current ??= Date.now();
  }, []);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const submitQuiz = useCallback(
    async (isAutoTimeout = false) => {
      if (submittedRef.current || questions.length === 0) return;
      submittedRef.current = true;
      setSubmitting(true);
      setError(null);
      if (isAutoTimeout) setTimedOut(true);

      const elapsed = Math.floor((Date.now() - (startedAt.current ?? Date.now())) / 1000);
      const observed = Math.min(totalDurationSeconds || 14400, Math.max(1, elapsed));

      try {
        const token = await getIdToken();
        if (!token) {
          throw new Error("Please sign in again to submit your answers.");
        }

        const payload = {
          quizId,
          answers: questions.map((q) => ({
            questionId: q.id,
            selectedOption: answersRef.current[q.id] ?? null,
          })),
          durationSecondsObserved: observed,
        };

        const res = await fetch("/api/quizzes", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(20_000),
        });

        const data = (await res.json().catch(() => null)) as
          | (QuizSubmissionResponse & { error?: string })
          | null;

        if (!res.ok || !data || !data.summary) {
          throw new Error(data?.error || `Request failed (${res.status})`);
        }

        setResult(data);
        onSubmitted?.(data);
        void refreshProfile().catch(() => null);
      } catch (err) {
        submittedRef.current = false;
        setError(err instanceof DOMException && err.name === "TimeoutError"
          ? "The server is taking longer than expected. Retry Submit to retrieve your result."
          : err instanceof Error ? err.message : "Failed to submit test.");
      } finally {
        setSubmitting(false);
      }
    },
    [getIdToken, onSubmitted, questions, quizId, refreshProfile, totalDurationSeconds]
  );

  useEffect(() => {
    if (totalDurationSeconds === 0 || result || questions.length === 0) return;
    const deadline = (startedAt.current ?? Date.now()) + totalDurationSeconds * 1000;
    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemainingSeconds(remaining);
      if (remaining === 0 && !expiredRef.current) {
        expiredRef.current = true;
        void submitQuiz(true);
      }
    };

    const timer = window.setInterval(updateCountdown, 1000);
    document.addEventListener("visibilitychange", updateCountdown);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", updateCountdown);
    };
  }, [questions.length, result, submitQuiz, totalDurationSeconds]);

  const answeredCount = useMemo(
    () => questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== null).length,
    [answers, questions]
  );

  if (result) {
    const { summary, xpAwarded, newBadges, review } = result;
    const focusQuestion = summary.accuracyPercent < 60 ? review.find((item) => !item.isCorrect)?.question : undefined;
    return (
      <div className="space-y-5">
        <Card variant="aurora" className="p-6 text-white">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-white/15 text-white border-white/25">
                  <Trophy className="h-3.5 w-3.5" />
                  {title} Complete
                </Badge>
                {timedOut && (
                  <Badge variant="warning" className="bg-amber-500/25 text-white border-amber-300/40">
                    Time Up - Auto Submitted
                  </Badge>
                )}
                {xpAwarded > 0 && (
                  <Badge className="bg-emerald-500/25 text-white border-emerald-300/40">
                    <Sparkles className="h-3.5 w-3.5" />
                    +{xpAwarded} XP Earned
                  </Badge>
                )}
              </div>
              <h2 className="font-heading text-2xl sm:text-3xl font-bold">
                Score: {summary.marks} / {summary.maxMarks} ({summary.accuracyPercent}% Accuracy)
              </h2>
              <p className="text-sm text-white/85">
                {summary.correct} correct • {summary.incorrect} incorrect • {summary.unanswered} skipped
              </p>
              {newBadges && newBadges.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {newBadges.map((badgeName) => (
                    <Badge key={badgeName} className="bg-white/20 text-white border-white/30">
                      Unlocked: {badgeName}
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={onBack}>
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
              {onNewSet && (
                <Button onClick={onNewSet} className="bg-white text-[#432394] hover:bg-white/90">
                  <RefreshCw className="h-4 w-4" />
                  New Question Set
                </Button>
              )}
            </div>
          </div>
        </Card>

        {focusQuestion && (
          <Card className="space-y-2 p-4">
            <h3 className="font-heading font-semibold">Work through one concept next</h3>
            <p className="text-sm text-muted">{focusQuestion.topic || focusQuestion.chapterName}</p>
            <Link
              className="inline-block text-sm font-medium text-primary underline"
              href={`/student/teacher?topic=${encodeURIComponent(focusQuestion.subject + " · " + focusQuestion.chapterName + " · " + focusQuestion.topic)}`}
            >
              Ask AI Teacher to explain it
            </Link>
          </Card>
        )}

        <div className="space-y-4">
          <h3 className="font-heading text-lg font-semibold">Detailed Solution Review</h3>
          {review.map((item, idx) => {
            const q = item.question;
            const statusVariant = item.isCorrect
              ? "success"
              : item.selectedOption === null
                ? "secondary"
                : "error";
            const statusLabel = item.isCorrect
              ? "Correct (+4)"
              : item.selectedOption === null
                ? "Unanswered (0)"
                : "Incorrect (-1)";

            return (
              <Card key={`${q.id}-${idx}`} className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">Q{idx + 1}</Badge>
                    <Badge variant="secondary">{q.subject}</Badge>
                    <span className="text-xs text-muted">{q.chapterName}</span>
                  </div>
                  <Badge variant={statusVariant}>{statusLabel}</Badge>
                </div>

                <div className="text-sm leading-relaxed font-medium text-foreground">
                  <MathText text={q.stem} />
                </div>

                <QuestionDetails question={q} />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {q.options.map((opt) => {
                    const isCorrectOpt = opt.index === item.correctOption;
                    const isUserWrongOpt =
                      item.selectedOption === opt.index && opt.index !== item.correctOption;

                    return (
                      <div
                        key={opt.index}
                        className={`rounded-[14px] border p-2.5 flex items-start gap-2 ${
                          isCorrectOpt
                            ? "border-success/50 bg-success/10 text-foreground"
                            : isUserWrongOpt
                              ? "border-error/50 bg-error/10 text-foreground"
                              : "border-border bg-secondary/20 text-muted"
                        }`}
                      >
                        <span className="font-bold shrink-0">{opt.index}.</span>
                        <QuestionOptionContent option={opt} />
                        {isCorrectOpt && <CheckCircle2 className="h-4 w-4 text-success shrink-0" />}
                        {isUserWrongOpt && <XCircle className="h-4 w-4 text-error shrink-0" />}
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-[14px] border border-primary/20 bg-primary/5 p-3 text-xs leading-relaxed space-y-1.5">
                  <p className="font-semibold text-primary">Explanation (Answer: Option {item.correctOption})</p>
                  <div className="text-foreground">
                    <MathText text={item.explanation} />
                  </div>
                  {!item.isCorrect && (
                    <div className="pt-1">
                      <Link
                        href={`/student/teacher?topic=${encodeURIComponent(
                          `${q.subject} - ${q.chapterName}: ${q.topic}`
                        )}`}
                      >
                        <Button variant="outline" size="sm">
                          <BookOpenText className="h-3.5 w-3.5" />
                          Ask AI Teacher about this concept
                        </Button>
                      </Link>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];
  if (!currentQuestion) {
    return null;
  }

  const timerTone =
    remainingSeconds <= 15
      ? "bg-error/15 text-error border-error/40"
      : remainingSeconds <= 60
        ? "bg-warning/15 text-warning border-warning/40"
        : "bg-primary/12 text-primary border-primary/25";

  const selected = answers[currentQuestion.id] ?? null;

  return (
    <div className="space-y-4">
      {fallbackNotice && (
        <div className="rounded-[18px] border border-primary/25 bg-primary/8 px-4 py-3 text-xs text-foreground">
          {fallbackNotice}
        </div>
      )}

      {error && (
        <div className="rounded-[18px] border border-error/40 bg-error/10 px-4 py-3 text-xs text-error flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button size="sm" variant="destructive" onClick={() => void submitQuiz(false)} disabled={submitting}>
            Retry Submit
          </Button>
        </div>
      )}

      <Card className="overflow-hidden">
        <CardHeader className="pb-3 border-b border-border/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onBack} disabled={submitting}>
                <ArrowLeft className="h-3.5 w-3.5" />
                Exit
              </Button>
              <span className="font-heading text-sm font-semibold">{title}</span>
              <Badge variant="default">
                Question {currentIndex + 1} / {questions.length}
              </Badge>
              <Badge variant="secondary">{currentQuestion.subject}</Badge>
              <Badge variant="outline" className="capitalize">
                {currentQuestion.difficulty}
              </Badge>
            </div>

            {secondsPerQuestion !== null && <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-mono font-semibold ${timerTone}`}
              title="1 minute per question countdown timer"
              role="timer"
              aria-label="Time remaining"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>{formatTimer(remainingSeconds)}</span>
              <span className="font-sans font-normal opacity-80">({secondsPerQuestion / 60}m/Q)</span>
            </div>}
          </div>

          <div className="pt-2 space-y-2">
            <Progress value={answeredCount} max={questions.length} />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
              <span>{currentQuestion.chapterName}</span>
              <span>
                {answeredCount} of {questions.length} answered
              </span>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-6 space-y-5">
          {/* Question Navigator Pills */}
          <div className="flex flex-wrap gap-1.5">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIndex;
              const isAnswered = answers[q.id] !== undefined && answers[q.id] !== null;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`h-7 min-w-[28px] rounded-[10px] px-2 text-xs font-medium transition-all cursor-pointer ${
                    isCurrent
                      ? "bg-primary text-white shadow-sm"
                      : isAnswered
                        ? "bg-primary/18 text-primary border border-primary/35"
                        : "bg-secondary/45 text-muted border border-border hover:border-primary/40"
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          {/* Stem & Structured Details */}
          <div className="space-y-3">
            <div className="text-base leading-relaxed font-medium text-foreground">
              <MathText text={currentQuestion.stem} />
            </div>

            <QuestionDetails question={currentQuestion} />
          </div>

          {/* 4 Options */}
          <div className="space-y-2.5">
            {currentQuestion.options.map((opt) => {
              const isSelected = selected === opt.index;
              return (
                <button
                  key={opt.index}
                  type="button"
                  disabled={submitting || (secondsPerQuestion !== null && remainingSeconds === 0)}
                  onClick={() =>
                    setAnswers((prev) => ({
                      ...prev,
                      [currentQuestion.id]: prev[currentQuestion.id] === opt.index ? null : opt.index,
                    }))
                  }
                  className={`w-full text-left rounded-[18px] border p-3.5 transition-all flex items-start gap-3 cursor-pointer ${
                    isSelected
                      ? "border-primary bg-primary/14 shadow-[0_0_0_1px_rgba(108,68,217,0.35)]"
                      : "border-border bg-secondary/20 hover:bg-secondary/40 hover:border-primary/40"
                  }`}
                >
                  <span
                    className={`h-6 w-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                      isSelected ? "bg-primary text-white" : "bg-secondary text-foreground"
                    }`}
                  >
                    {opt.index}
                  </span>
                  <QuestionOptionContent option={opt} />
                </button>
              );
            })}
          </div>

          {/* Navigation Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/60">
            <Button
              variant="outline"
              disabled={currentIndex === 0 || submitting}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </Button>

            <div className="flex items-center gap-2">
              {currentIndex < questions.length - 1 ? (
                <Button
                  disabled={submitting}
                  onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                >
                  Next Question
                  <ChevronRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  variant="success"
                  disabled={submitting}
                  onClick={() => void submitQuiz(false)}
                >
                  {submitting ? "Submitting..." : "Submit Test"}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
