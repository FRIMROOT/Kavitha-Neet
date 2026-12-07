"use client";

import React, { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Loader2, Sparkles } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { useGuardianData } from "@/hooks/use-guardian-data";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BentoSkeleton, PageHeader } from "@/components/ui/page-primitives";
import { SUBJECT_LIST } from "@/config/syllabus";

interface GuardianReport {
  id: string;
  weekKey: string;
  dateKey: string;
  headline: string;
  summary: string;
  strengths: string[];
  risksAndGaps: string[];
  recommendedFocus: string[];
  generatedBy: "ai" | "deterministic";
}

export default function GuardianAnalyticsPage() {
  const { data, loading } = useGuardianData();
  const authFetch = useAuthFetch();
  const [report, setReport] = useState<GuardianReport | null>(null);
  const [generating, setGenerating] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    let active = true;
    authFetch<{ report: GuardianReport }>("/api/guardian/performance-report")
      .then((res) => {
        if (active) setReport(res.report);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [data, authFetch]);

  const handleRefreshReport = async () => {
    setGenerating(true);
    setReportError(null);
    try {
      const res = await authFetch<{ report: GuardianReport }>("/api/guardian/performance-report", {
        method: "POST",
      });
      setReport(res.report);
    } catch (err) {
      setReportError(err instanceof Error ? err.message : "Failed to generate AI performance report.");
    } finally {
      setGenerating(false);
    }
  };

  const subjectChart = SUBJECT_LIST.map((s) => {
    const items = (data?.mastery ?? []).filter((m) => m.subject === s);
    const attempted = items.reduce((a, b) => a + b.totalAttempted, 0);
    const correct = items.reduce((a, b) => a + b.totalCorrect, 0);
    return {
      subject: s,
      accuracy: attempted > 0 ? Math.round((correct / attempted) * 1000) / 10 : 0,
      attempted,
    };
  });

  const dailyRows = [...(data?.dailyStats ?? [])].reverse();
  const weeklyRows = dailyRows.slice(-7);
  const weeklyQuestions = weeklyRows.reduce((a, b) => a + (b.questionsAnswered || 0), 0);
  const weeklyCorrect = weeklyRows.reduce((a, b) => a + (b.correctAnswers || 0), 0);
  const weeklyAccuracy =
    weeklyQuestions > 0 ? Math.round((weeklyCorrect / weeklyQuestions) * 1000) / 10 : null;
  const monthlyQuestions = dailyRows.reduce((a, b) => a + (b.questionsAnswered || 0), 0);
  const monthlyCorrect = dailyRows.reduce((a, b) => a + (b.correctAnswers || 0), 0);
  const monthlyAccuracy =
    monthlyQuestions > 0 ? Math.round((monthlyCorrect / monthlyQuestions) * 1000) / 10 : null;
  const monthlyMinutes = Math.round(
    dailyRows.reduce((a, b) => a + (b.studySecondsObserved || 0), 0) / 60
  );

  return (
    <AppShell roleOverride="guardian">
      <div className="space-y-6">
        <PageHeader
          badge="Guardian Academic Insights"
          title="Weekly, Monthly & Chapter Analytics"
          description="Real observed weekly and 30-day progress, chapter-by-chapter mastery, and automated AI performance briefs."
        />

        {loading ? (
          <BentoSkeleton rows={1} />
        ) : (
          <>
            {/* Weekly vs Monthly Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="p-4">
                <p className="text-xs text-muted">Weekly Questions (7d)</p>
                <p className="font-mono-tabular text-2xl font-bold mt-1">{weeklyQuestions}</p>
                <p className="text-[11px] text-muted mt-0.5">
                  Accuracy: {weeklyAccuracy !== null ? `${weeklyAccuracy}%` : "—"}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs text-muted">Monthly Questions (30d)</p>
                <p className="font-mono-tabular text-2xl font-bold mt-1">{monthlyQuestions}</p>
                <p className="text-[11px] text-muted mt-0.5">
                  Accuracy: {monthlyAccuracy !== null ? `${monthlyAccuracy}%` : "—"}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs text-muted">30-Day Study Time</p>
                <p className="font-mono-tabular text-2xl font-bold mt-1">{monthlyMinutes}m</p>
                <p className="text-[11px] text-muted mt-0.5">Observed active timer minutes</p>
              </Card>
              <Card className="p-4">
                <p className="text-xs text-muted">30-Day XP Earned</p>
                <p className="font-mono-tabular text-2xl font-bold text-primary mt-1">
                  {dailyRows.reduce((a, b) => a + (b.xpEarned || 0), 0)} XP
                </p>
                <p className="text-[11px] text-muted mt-0.5">Completed mocks & quizzes</p>
              </Card>
            </div>

            {/* AI-Generated Guardian Performance Report */}
            <Card variant="glass">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Sparkles className="h-5 w-5 text-primary" />
                      {report?.headline || "Weekly Performance Report"}
                    </CardTitle>
                    <CardDescription>
                      {report
                        ? `Source: ${report.generatedBy === "ai" ? "Learning AI" : "Deterministic Telemetry"} • ${report.dateKey}`
                        : "Automated parent summary of mock scores, study activity, and priority gaps"}
                    </CardDescription>
                  </div>
                  <Button size="sm" onClick={() => void handleRefreshReport()} disabled={generating}>
                    {generating ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Refreshing Report...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        Generate AI Brief
                      </>
                    )}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                {reportError && (
                  <p role="alert" className="text-xs text-error">
                    {reportError}
                  </p>
                )}
                {report && (
                  <>
                    <p className="leading-relaxed">{report.summary}</p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                      <div className="rounded-[16px] bg-success/10 border border-success/25 p-3.5 space-y-1.5">
                        <p className="font-semibold text-success">Observed Strengths</p>
                        <ul className="list-disc pl-4 space-y-1 text-foreground/90">
                          {report.strengths.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-[16px] bg-warning/10 border border-warning/25 p-3.5 space-y-1.5">
                        <p className="font-semibold text-warning">Priority Gaps</p>
                        <ul className="list-disc pl-4 space-y-1 text-foreground/90">
                          {report.risksAndGaps.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="rounded-[16px] bg-primary/10 border border-primary/25 p-3.5 space-y-1.5">
                        <p className="font-semibold text-primary">Next Focus</p>
                        <ul className="list-disc pl-4 space-y-1 text-foreground/90">
                          {report.recommendedFocus.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Card>
                <CardHeader>
                  <CardTitle>30-Day Daily Question Activity</CardTitle>
                  <CardDescription>Daily questions solved across mocks and quizzes</CardDescription>
                </CardHeader>
                <CardContent className="h-64">
                  {dailyRows.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={dailyRows}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                        <XAxis dataKey="dateKey" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Area
                          type="monotone"
                          dataKey="questionsAnswered"
                          stroke="#6C44D9"
                          fill="#9671F6"
                          fillOpacity={0.25}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-sm text-muted text-center py-20">
                      No daily study activity recorded yet.
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Subject Accuracy Comparison</CardTitle>
                  <CardDescription>Aggregated across exams and practice sessions</CardDescription>
                </CardHeader>
                <CardContent className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={subjectChart}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="subject" />
                      <YAxis domain={[0, 100]} />
                      <Tooltip />
                      <Bar dataKey="accuracy" fill="#6C44D9" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>All Tracked Chapters</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(data?.mastery ?? []).length === 0 ? (
                  <p className="text-sm text-muted">No chapter mastery records yet.</p>
                ) : (
                  data!.mastery.map((m) => (
                    <div
                      key={m.chapterId}
                      className="rounded-[14px] border border-border p-3 flex items-center justify-between text-sm"
                    >
                      <div>
                        <p className="font-medium">{m.chapterName}</p>
                        <p className="text-xs text-muted">
                          {m.subject} • {m.totalCorrect}/{m.totalAttempted} correct
                        </p>
                      </div>
                      <Badge variant={m.masteryPercent >= 70 ? "success" : "warning"}>
                        {m.masteryPercent}%
                      </Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
