"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, RefreshCw, Search } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { MathText } from "@/components/question-paper/math-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { BentoSkeleton, EmptyState } from "@/components/ui/page-primitives";
import { SUBJECT_LIST } from "@/config/syllabus";
import type { MistakeRecord, SanitizedQuestion } from "@/types/domain";

interface MistakeItem extends MistakeRecord {
  question: SanitizedQuestion | null;
}

export default function MistakeNotebookPage() {
  const router = useRouter();
  const { profile, loading: authLoading } = useAuth();
  const authFetch = useAuthFetch();

  const [mistakes, setMistakes] = useState<MistakeItem[]>([]);
  const [subject, setSubject] = useState("All");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryFeedback, setRetryFeedback] = useState<
    Record<string, { isCorrect: boolean; correctOption: number; nextIntervalDays: number; xpAwarded: number }>
  >({});

  const loadMistakes = useCallback(async () => {
    try {
      const res = await authFetch<{ mistakes: MistakeItem[] }>(
        `/api/student/mistakes?subject=${encodeURIComponent(subject)}`
      );
      setMistakes(res.mistakes || []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load mistakes.");
    } finally {
      setLoading(false);
    }
  }, [authFetch, subject]);

  useEffect(() => {
    if (!authLoading && !profile) {
      router.replace("/login");
      return;
    }
    if (!profile) return;
    let active = true;
    authFetch<{ mistakes: MistakeItem[] }>(
      `/api/student/mistakes?subject=${encodeURIComponent(subject)}`
    )
      .then((res) => {
        if (!active) return;
        setMistakes(res.mistakes || []);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load mistakes.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, profile, router, authFetch, subject]);

  const handleRetry = async (mistakeId: string, selectedOption: number) => {
    try {
      setError(null);
      const res = await authFetch<{
        isCorrect: boolean;
        correctOption: number;
        nextIntervalDays: number;
        xpAwarded: number;
      }>("/api/student/mistakes", {
        method: "POST",
        body: JSON.stringify({ mistakeId, selectedOption }),
      });
      setRetryFeedback((prev) => ({ ...prev, [mistakeId]: res }));
      await loadMistakes();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record retry.");
    }
  };

  const visible = mistakes.filter((m) =>
    search.trim()
      ? m.chapterName.toLowerCase().includes(search.toLowerCase()) ||
        m.topic.toLowerCase().includes(search.toLowerCase()) ||
        (m.question?.stem || "").toLowerCase().includes(search.toLowerCase())
      : true
  );

  return (
    <AppShell roleOverride="student">
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Badge variant="default">Persistent Error Log</Badge>
            <h1 className="font-heading text-3xl font-bold mt-2">Mistake Notebook</h1>
            <p className="text-sm text-muted mt-1">
              Historical mistakes are preserved even after mastery so you can track long-term retention.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="h-4 w-4 text-muted absolute left-3 top-3" />
              <Input
                placeholder="Search topic or stem..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            {(["All", ...SUBJECT_LIST] as const).map((s) => (
              <Button
                key={s}
                size="sm"
                variant={subject === s ? "default" : "outline"}
                onClick={() => setSubject(s)}
              >
                {s}
              </Button>
            ))}
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-[14px] border border-error/40 bg-error/10 p-3 text-sm text-error">
            {error}
          </div>
        )}

        {loading ? (
          <BentoSkeleton rows={1} />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={<RefreshCw className="h-6 w-6" />}
            title="No Mistakes Recorded Yet"
            description="Incorrect answers from daily mock exams and quizzes automatically appear here with spaced review schedules."
          />
        ) : (
          <div className="space-y-4">
            {visible.map((m) => {
              const fb = retryFeedback[m.id];
              return (
                <Card key={m.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{m.subject}</Badge>
                      <Badge variant="secondary">{m.chapterName}</Badge>
                      <Badge variant={m.status === "mastered" ? "success" : "warning"}>
                        {m.status.replace(/_/g, " ")}
                      </Badge>
                    </div>
                    <span className="text-xs text-muted font-mono-tabular">
                      Repeats: {m.repeatCount} • Next review: {m.nextRevisionAt.slice(0, 10)}
                    </span>
                  </div>

                  {m.question && (
                    <>
                      <div className="font-paper text-[15px]">
                        <MathText text={m.question.stem} />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {m.question.options.map((opt) => (
                          <button
                            key={opt.index}
                            type="button"
                            onClick={() => void handleRetry(m.id, opt.index)}
                            className="text-left rounded-[12px] border border-border hover:border-primary hover:bg-primary/5 p-2.5 text-sm flex items-start gap-2 transition-colors"
                          >
                            <span className="font-mono-tabular font-bold">({opt.index})</span>
                            <span>
                              <MathText text={opt.text} />
                            </span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  {fb && (
                    <div
                      className={`rounded-[12px] p-3 text-xs flex items-center gap-2 ${
                        fb.isCorrect ? "bg-success/12 text-success" : "bg-error/12 text-error"
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>
                        {fb.isCorrect
                          ? `Correct! Next spaced review in ${fb.nextIntervalDays} day(s).${
                              fb.xpAwarded ? ` +${fb.xpAwarded} XP!` : ""
                            }`
                          : `Incorrect — correct option is (${fb.correctOption}). Scheduled again in 1 day.`}
                      </span>
                    </div>
                  )}

                  <p className="text-xs text-muted bg-secondary/25 rounded-[12px] p-3">
                    <strong>Explanation:</strong> <MathText text={m.explanation} />
                  </p>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
