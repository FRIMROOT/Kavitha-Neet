"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck, CheckCircle2, Sparkles } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BentoSkeleton, PageHeader } from "@/components/ui/page-primitives";
import { Progress } from "@/components/ui/progress";
import type { RevisionTask } from "@/types/domain";

export default function RevisionCentrePage() {
  const router = useRouter();
  const { profile, loading: authLoading } = useAuth();
  const authFetch = useAuthFetch();
  const [tasks, setTasks] = useState<RevisionTask[]>([]);
  const [weakChapters, setWeakChapters] = useState<
    Array<{ chapterId: string; chapterName: string; subject: string; masteryPercent: number }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const res = await authFetch<{ tasks: RevisionTask[]; weakChapters: typeof weakChapters }>(
        "/api/student/revision"
      );
      setTasks(res.tasks || []);
      setWeakChapters(res.weakChapters || []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load revision queue.");
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    if (!authLoading && !profile) {
      router.replace("/login");
      return;
    }
    if (!profile) return;
    let active = true;
    authFetch<{ tasks: RevisionTask[]; weakChapters: typeof weakChapters }>("/api/student/revision")
      .then((res) => {
        if (!active) return;
        setTasks(res.tasks || []);
        setWeakChapters(res.weakChapters || []);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load revision queue.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, profile, router, authFetch]);

  const markRevised = async (taskId: string, mastered: boolean) => {
    try {
      setError(null);
      await authFetch("/api/student/revision", {
        method: "POST",
        body: JSON.stringify({ taskId, mastered }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update revision task.");
    }
  };

  return (
    <AppShell roleOverride="student">
      <div className="space-y-6">
        <PageHeader
          badge="Spaced Repetition (1 • 3 • 7 • 14 • 30 Days)"
          title="Personalized Revision Centre"
          description="Deterministic retention intervals combined with weak-chapter prioritization."
          actions={
            <Link href="/student/flashcards">
              <Button variant="outline">Open Flashcards Deck</Button>
            </Link>
          }
        />

        {error && (
          <div role="alert" className="rounded-[14px] border border-error/40 bg-error/10 p-3 text-sm text-error">
            {error}
          </div>
        )}

        {loading ? (
          <BentoSkeleton rows={1} />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CalendarCheck className="h-5 w-5 text-primary" />
                  Scheduled Revision Queue ({tasks.filter((t) => t.status === "pending").length} pending)
                </CardTitle>
                <CardDescription>
                  Confirming recall advances the item to the next interval; missing resets to 1 day.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {tasks.length === 0 ? (
                  <p className="text-sm text-muted py-6 text-center">
                    No revision tasks scheduled yet. Complete quizzes or mock exams to populate spaced repetition.
                  </p>
                ) : (
                  tasks.map((t) => (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border p-3.5"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline">{t.subject}</Badge>
                          <span className="font-medium text-sm">{t.chapterName}</span>
                        </div>
                        <p className="text-xs text-muted mt-1">
                          Topic: {t.topic} • Interval: {t.intervalDays}d • Due: {t.dueAt.slice(0, 10)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {t.status === "completed" ? (
                          <Badge variant="success">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Revised
                          </Badge>
                        ) : (
                          <>
                            <Button size="sm" variant="outline" onClick={() => void markRevised(t.id, false)}>
                              Need Re-review
                            </Button>
                            <Button size="sm" onClick={() => void markRevised(t.id, true)}>
                              Mark Revised
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-primary" />
                  Weak Chapters (&lt; 65% Mastery)
                </CardTitle>
                <CardDescription>Chapters needing targeted reinforcement</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {weakChapters.length === 0 ? (
                  <p className="text-sm text-muted py-6 text-center">
                    No weak chapters flagged yet based on observed attempts.
                  </p>
                ) : (
                  weakChapters.map((c) => (
                    <div key={c.chapterId} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium">
                          {c.chapterName} ({c.subject})
                        </span>
                        <span className="font-mono-tabular">{c.masteryPercent}%</span>
                      </div>
                      <Progress value={c.masteryPercent} />
                      <Link
                        href={`/student/quizzes?mode=chapter_test&chapterId=${c.chapterId}`}
                        className="text-[11px] text-primary hover:underline inline-block"
                      >
                        Practice this chapter →
                      </Link>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
