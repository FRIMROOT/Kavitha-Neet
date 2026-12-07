"use client";

import React from "react";
import Link from "next/link";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, CheckCircle2, Cpu, Database, ShieldCheck, Trophy } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useGuardianData } from "@/hooks/use-guardian-data";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BentoSkeleton, EmptyState, PageHeader } from "@/components/ui/page-primitives";
import { Progress } from "@/components/ui/progress";

export default function GuardianDashboardPage() {
  const { data, loading, error, reload } = useGuardianData();

  const scoreTrend = (data?.attempts ?? [])
    .filter((a) => a.status === "completed" && a.scoreBreakdown)
    .slice(0, 14)
    .reverse()
    .map((a) => ({
      date: a.assignedDate,
      score: a.scoreBreakdown!.totalScore,
    }));

  const weakChapters = [...(data?.mastery ?? [])]
    .filter((m) => m.totalAttempted > 0)
    .sort((a, b) => a.masteryPercent - b.masteryPercent)
    .slice(0, 5);

  return (
    <AppShell roleOverride="guardian">
      {loading ? (
        <BentoSkeleton rows={2} />
      ) : error || !data ? (
        <EmptyState
          icon={<AlertTriangle className="h-6 w-6 text-warning" />}
          title="Guardian Dashboard Unavailable"
          description={error || "Unable to load linked student overview."}
          action={<Button onClick={() => void reload()}>Retry</Button>}
        />
      ) : (
        <div className="space-y-6">
          <PageHeader
            badge={`Fully Automated Supervision • ${data.dateKey} (IST)`}
            title={`${data.student.displayName} — Progress Overview`}
            description={`Target Score: ${data.student.targetScore}/720 • Level ${data.student.level} (${data.student.totalXp} XP)`}
            actions={
              <Badge variant="success" className="py-1.5 px-3">
                <ShieldCheck className="h-4 w-4" />
                Zero Manual Question Approval Needed
              </Badge>
            }
          />

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <Card className="p-4">
              <p className="text-xs text-muted">Latest Exam</p>
              <p className="font-mono-tabular text-2xl font-bold text-primary mt-1">
                {data.performance.latestScore !== null ? `${data.performance.latestScore}/720` : "—"}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted">Personal Best</p>
              <p className="font-mono-tabular text-2xl font-bold mt-1 flex items-center gap-1.5">
                <Trophy className="h-4 w-4 text-warning" />
                {data.performance.personalBest !== null ? `${data.performance.personalBest}/720` : "—"}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted">Average Score</p>
              <p className="font-mono-tabular text-2xl font-bold mt-1">
                {data.performance.averageScore !== null ? `${data.performance.averageScore}/720` : "—"}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted">Weekly Skips Used</p>
              <p className="font-mono-tabular text-2xl font-bold mt-1">
                {data.skipRecord.skipsUsed} / {data.skipRecord.weeklyAllowance}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted">Attendance</p>
              <p className="font-mono-tabular text-2xl font-bold mt-1">
                {data.performance.completedCount} done
              </p>
              <p className="text-[11px] text-muted mt-0.5">
                {data.performance.skippedCount} skipped • {data.performance.missedCount} missed
              </p>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Daily Examination Score Trend</CardTitle>
                <CardDescription>Observed 720-mark mock examination results</CardDescription>
              </CardHeader>
              <CardContent className="h-60">
                {scoreTrend.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={scoreTrend}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 720]} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Area type="monotone" dataKey="score" stroke="#6C44D9" fill="#9671F6" fillOpacity={0.25} />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-sm text-muted text-center py-20">
                    No completed mock examinations recorded yet.
                  </p>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle>Priority Weak Chapters</CardTitle>
                <CardDescription>Chapters automatically targeted by Learning AI</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {weakChapters.length === 0 ? (
                  <p className="text-sm text-muted py-6 text-center">No weak chapter telemetry yet.</p>
                ) : (
                  weakChapters.map((c) => (
                    <div key={c.chapterId} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">
                          {c.chapterName} ({c.subject})
                        </span>
                        <span className="font-mono-tabular">{c.masteryPercent}%</span>
                      </div>
                      <Progress value={c.masteryPercent} />
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* System Health Summary Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Link href="/guardian/ai-monitor">
              <Card className="p-5 hover:border-primary/50 transition-colors h-full">
                <div className="flex items-center justify-between">
                  <Cpu className="h-5 w-5 text-primary" />
                  <Badge variant="outline">Dual Gemini</Badge>
                </div>
                <p className="font-heading font-semibold mt-3">AI Engine Budgets</p>
                <p className="text-xs text-muted mt-1 font-mono-tabular">
                  Exam AI: {data.aiMonitor.examAI.requestsUsed}/{data.aiMonitor.examAI.dailyLimit} • Learning AI:{" "}
                  {data.aiMonitor.learningAI.requestsUsed}/{data.aiMonitor.learningAI.dailyLimit}
                </p>
              </Card>
            </Link>

            <Link href="/guardian/question-bank">
              <Card className="p-5 hover:border-primary/50 transition-colors h-full">
                <div className="flex items-center justify-between">
                  <Database className="h-5 w-5 text-primary" />
                  <Badge variant={data.questionBank.todayPaperReady ? "success" : "warning"}>
                    {data.questionBank.todayPaperReady ? "Today Ready" : "Pending Assembly"}
                  </Badge>
                </div>
                <p className="font-heading font-semibold mt-3">Question Bank & Reserves</p>
                <p className="text-xs text-muted mt-1 font-mono-tabular">
                  {data.questionBank.totalEligible} auto-accepted Qs • {data.questionBank.reserveExamsCount} reserve exams
                </p>
              </Card>
            </Link>

            <Link href="/guardian/system-health">
              <Card className="p-5 hover:border-primary/50 transition-colors h-full">
                <div className="flex items-center justify-between">
                  <CheckCircle2 className="h-5 w-5 text-success" />
                  <Badge variant="secondary">{data.systemAlerts.filter((a) => !a.resolved).length} alerts</Badge>
                </div>
                <p className="font-heading font-semibold mt-3">Automation & Health</p>
                <p className="text-xs text-muted mt-1">
                  {data.automationRuns[0]
                    ? `Last run: ${data.automationRuns[0].jobType} (${data.automationRuns[0].status})`
                    : "No scheduled runs recorded yet"}
                </p>
              </Card>
            </Link>
          </div>
        </div>
      )}
    </AppShell>
  );
}
