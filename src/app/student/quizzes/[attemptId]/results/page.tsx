"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { QuestionDetails, QuestionOptionContent } from "@/components/questions/question-details";
import { MathText } from "@/components/question-paper/math-text";
import { Card } from "@/components/ui/card";
import { BentoSkeleton, PageHeader } from "@/components/ui/page-primitives";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import type { AttemptHistoryRow } from "@/lib/student/attempt-history";
import type { SanitizedQuestion } from "@/types/domain";

interface QuizResult {
  attempt: AttemptHistoryRow;
  review: Array<{ id: string; stem: string | null; question: SanitizedQuestion | null; selectedOption: number | null; correctOption: number | null; explanation: string | null; marks: number | null }>;
}

export default function SavedQuizResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { profile, loading } = useAuth();
  const load = useAuthFetch();
  const [result, setResult] = useState<QuizResult | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!profile) return;
    const controller = new AbortController();
    void load<QuizResult>(`/api/quizzes/${encodeURIComponent(attemptId)}/results`, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setResult(data);
    }).catch((error: Error) => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [attemptId, load, profile]);

  const counts = result?.attempt.counts;
  return <AppShell roleOverride="student"><div className="space-y-5">
    <Link href="/student/history?kind=quiz" className="text-primary underline">Quiz history</Link>
    <PageHeader title={result?.attempt.label ?? "Quiz Result"} description={result ? `${result.attempt.date} · Completed · ${result.attempt.score} / ${result.attempt.maxScore}` : ""} />
    {!loading && !profile ? <Link href="/login" className="underline">Sign in to view your result</Link>
      : error ? <p role="alert" className="text-error">{error}</p>
        : !result ? <BentoSkeleton rows={1} /> : <>
          {counts && <p className="text-sm">{counts.correct + counts.incorrect} answered · {counts.unanswered} blank · {counts.correct} correct · {counts.incorrect} mistakes</p>}
          {result.review.map((item, index) => <Card key={item.id} className="space-y-3 p-4">
            <p className="font-semibold">Question {index + 1} · {item.marks === null ? "Marks unavailable" : `${item.marks > 0 ? "+" : ""}${item.marks} marks`}</p>
            {item.stem && <MathText text={item.stem} />}
            {item.question && <QuestionDetails question={item.question} />}
            {item.question && <ol className="space-y-2 text-sm">{item.question.options.map((option) => <li key={option.index} className="rounded border border-border p-2">
              {option.index}. <QuestionOptionContent option={option} />
              {item.selectedOption === option.index && <span className="ml-2 font-semibold">Your answer</span>}
              {item.correctOption === option.index && <span className="ml-2 font-semibold text-success">Correct</span>}
            </li>)}</ol>}
            <p className="text-sm text-muted">{item.selectedOption === null ? "Left blank" : `Selected option ${item.selectedOption}`}{!item.question && " · Original options unavailable"}</p>
            {item.explanation && <MathText text={item.explanation} />}
          </Card>)}
        </>}
  </div></AppShell>;
}
