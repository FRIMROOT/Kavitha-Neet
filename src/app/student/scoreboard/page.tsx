"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Flame, Trophy } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ScoreboardData {
  dateKey: string;
  streak: { currentStreak: number; longestStreak: number };
  metrics: {
    latestScore: number | null;
    highestScore: number | null;
    averageScore: number | null;
    dailyAccuracy: number | null;
    weeklyAccuracy: number | null;
    totalQuestionsAnswered: number;
  };
  recentExamScores: Array<{ date: string; score: number; accuracy: number }>;
  quizzes: Array<{
    id: string;
    mode: string;
    completedAt?: string;
    summary?: { marks: number; maxMarks: number; accuracyPercent: number };
  }>;
  dailyActivity: Array<{ dateKey: string; xpEarned?: number; questionsAnswered?: number }>;
}

export default function ScoreboardPage() {
  const router = useRouter();
  const { profile, loading: authLoading } = useAuth();
  const authFetch = useAuthFetch();
  const [data, setData] = useState<ScoreboardData | null>(null);
  const [windowView, setWindowView] = useState<"daily" | "weekly" | "monthly" | "all">("daily");

  useEffect(() => {
    if (!authLoading && !profile) router.replace("/login");
    if (profile) {
      void authFetch<ScoreboardData>("/api/student/dashboard").then(setData).catch(() => {});
    }
  }, [authLoading, profile, router, authFetch]);

  const sliceDays =
    windowView === "daily" ? 1 : windowView === "weekly" ? 7 : windowView === "monthly" ? 30 : 365;
  const activitySlice = (data?.dailyActivity ?? []).slice(-sliceDays);
  const windowXp = activitySlice.reduce((a, b) => a + (b.xpEarned || 0), 0);
  const windowQuestions = activitySlice.reduce((a, b) => a + (b.questionsAnswered || 0), 0);

  return (
    <AppShell roleOverride="student">
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Badge variant="default">Personal Best Competition</Badge>
            <h1 className="font-heading text-3xl font-bold mt-2">Daily Scoreboard</h1>
            <p className="text-sm text-muted mt-1">
              Full 720-mark NEET exams and smaller practice quizzes are tracked distinctly.
            </p>
          </div>
          <div className="flex gap-2">
            {(["daily", "weekly", "monthly", "all"] as const).map((v) => (
              <Button
                key={v}
                size="sm"
                variant={windowView === v ? "default" : "outline"}
                onClick={() => setWindowView(v)}
                className="capitalize"
              >
                {v === "all" ? "All-Time" : v}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-5">
            <p className="text-xs text-muted">All-Time Exam Best</p>
            <p className="font-mono-tabular text-2xl font-bold text-primary mt-1">
              {data?.metrics.highestScore !== null && data?.metrics.highestScore !== undefined
                ? `${data.metrics.highestScore}/720`
                : "—"}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs text-muted">Latest Full Exam</p>
            <p className="font-mono-tabular text-2xl font-bold mt-1">
              {data?.metrics.latestScore !== null && data?.metrics.latestScore !== undefined
                ? `${data.metrics.latestScore}/720`
                : "—"}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs text-muted capitalize">{windowView} XP & Questions</p>
            <p className="font-mono-tabular text-2xl font-bold mt-1">{windowXp} XP</p>
            <p className="text-xs text-muted mt-1">{windowQuestions} questions solved</p>
          </Card>
          <Card className="p-5">
            <p className="text-xs text-muted">Study Streak</p>
            <p className="font-mono-tabular text-2xl font-bold mt-1 flex items-center gap-1.5">
              <Flame className="h-5 w-5 text-warning" />
              {data?.streak.currentStreak ?? 0}d
            </p>
            <p className="text-xs text-muted mt-1">Longest: {data?.streak.longestStreak ?? 0}d</p>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-primary" />
                Full NEET Mock Scores (Out of 720)
              </CardTitle>
              <CardDescription>180-question OMR examinations</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {data?.recentExamScores.length ? (
                [...data.recentExamScores].reverse().map((ex) => (
                  <div
                    key={ex.date}
                    className="flex items-center justify-between rounded-[14px] border border-border p-3 text-sm"
                  >
                    <span className="font-mono-tabular">{ex.date}</span>
                    <div className="flex items-center gap-3">
                      <Badge variant="outline">{ex.accuracy}% acc</Badge>
                      <span className="font-mono-tabular font-bold text-primary">
                        {ex.score}/720
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted py-6 text-center">No mock exams completed yet.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent Quiz & Practice Scores</CardTitle>
              <CardDescription>Separated from full 720-mark mock scores</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {data?.quizzes.length ? (
                data.quizzes.slice(0, 8).map((q) => (
                  <div
                    key={q.id}
                    className="flex items-center justify-between rounded-[14px] border border-border p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium capitalize">{q.mode.replace(/_/g, " ")}</p>
                      <p className="text-xs text-muted">{q.completedAt?.slice(0, 10) || "In progress"}</p>
                    </div>
                    {q.summary ? (
                      <span className="font-mono-tabular font-bold">
                        {q.summary.marks}/{q.summary.maxMarks} ({q.summary.accuracyPercent}%)
                      </span>
                    ) : (
                      <Badge variant="outline">Active</Badge>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted py-6 text-center">No quizzes completed yet.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
