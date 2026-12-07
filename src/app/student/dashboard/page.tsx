"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  Award,
  BookOpen,
  BookOpenText,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Flame,
  GraduationCap,
  Layers,
  NotebookPen,
  RefreshCw,
  SkipForward,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Upload,
  Zap,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BentoSkeleton, EmptyState } from "@/components/ui/page-primitives";
import { Progress } from "@/components/ui/progress";
import type { ExamAttemptRecord, StudyPlan, UserProfile } from "@/types/domain";
import type { LevelProgress } from "@/lib/xp/xp-engine";

interface DashboardPayload {
  dateKey: string;
  profile: UserProfile;
  levelProgress: LevelProgress;
  streak: { currentStreak: number; longestStreak: number };
  todayExam: {
    attempt: ExamAttemptRecord | null;
    examMeta: {
      id: string;
      bookletCode: string;
      totalQuestions: number;
      totalMarks: number;
      mainDurationMinutes: number;
      graceDurationMinutes: number;
    } | null;
    skipEligibility: {
      eligible: boolean;
      reason?: string;
      remainingSkips: number;
      isSunday: boolean;
    };
  };
  metrics: {
    latestScore: number | null;
    highestScore: number | null;
    averageScore: number | null;
    recentImprovement: number | null;
    dailyAccuracy: number | null;
    weeklyAccuracy: number | null;
    totalQuestionsAnswered: number;
    totalStudySeconds: number;
    dueMistakesCount: number;
    dueRevisionsCount: number;
    unlockedAchievementsCount: number;
  };
  subjectMastery: Record<string, { attempted: number; correct: number; masteryPercent: number }>;
  weakChapters: Array<{ chapterId: string; chapterName: string; subject: string; masteryPercent: number }>;
  recentExamScores: Array<{ date: string; score: number; accuracy: number }>;
  dailyActivity: Array<{ dateKey: string; questionsAnswered?: number; xpEarned?: number }>;
  studyPlan: StudyPlan;
}

const SHORTCUTS = [
  { label: "Daily Quiz", href: "/student/quizzes", icon: Zap },
  { label: "Quick Test", href: "/student/quizzes?mode=quick_test", icon: Clock },
  { label: "Physics", href: "/student/subjects?subject=Physics", icon: GraduationCap },
  { label: "Chemistry", href: "/student/subjects?subject=Chemistry", icon: BookOpen },
  { label: "Botany", href: "/student/subjects?subject=Botany", icon: Sparkles },
  { label: "Zoology", href: "/student/subjects?subject=Zoology", icon: Sparkles },
  { label: "Chapters", href: "/student/chapters", icon: NotebookPen },
  { label: "PYQ Bank", href: "/student/practice", icon: FileText },
  { label: "Mistakes", href: "/student/mistakes", icon: RefreshCw },
  { label: "Revision", href: "/student/revision", icon: Calendar },
  { label: "Flashcards", href: "/student/flashcards", icon: Layers },
  { label: "AI Teacher", href: "/student/teacher", icon: BookOpenText },
  { label: "Goals", href: "/student/goals", icon: Target },
];

export default function StudentDashboardPage() {
  const router = useRouter();
  const { profile, loading: authLoading } = useAuth();
  const authFetch = useAuthFetch();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [skipping, setSkipping] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await authFetch<DashboardPayload>("/api/student/dashboard");
      setData(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    if (!authLoading && !profile) {
      router.replace("/login");
      return;
    }
    if (profile?.role === "guardian") {
      router.replace("/guardian/dashboard");
      return;
    }
    if (!profile) return;
    let active = true;
    authFetch<DashboardPayload>("/api/student/dashboard")
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load dashboard.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, profile, router, authFetch]);

  const handleSkipToday = async () => {
    if (!confirm("Skip today's full NEET examination? This uses 1 of your 3 weekly skips.")) return;
    try {
      setSkipping(true);
      await authFetch("/api/exams/skip", { method: "POST", body: JSON.stringify({}) });
      await loadDashboard();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Unable to skip exam.");
    } finally {
      setSkipping(false);
    }
  };

  const toggleStudyTask = async (taskId: string, completed: boolean) => {
    if (!data) return;
    const optimisticTasks = data.studyPlan.tasks.map((t) =>
      t.id === taskId ? { ...t, completed } : t
    );
    setData({ ...data, studyPlan: { ...data.studyPlan, tasks: optimisticTasks } });
    try {
      await authFetch("/api/student/goals", {
        method: "PATCH",
        body: JSON.stringify({ taskId, completed }),
      });
    } catch {
      await loadDashboard();
    }
  };

  const daysUntilNeet = data?.profile.targetExamDate
    ? Math.max(
        0,
        Math.ceil(
          (new Date(`${data.profile.targetExamDate}T00:00:00Z`).getTime() -
            new Date(`${data.dateKey}T00:00:00Z`).getTime()) /
            (1000 * 60 * 60 * 24)
        )
      )
    : null;

  const examAttempt = data?.todayExam.attempt;
  const examStatus = examAttempt?.status ?? (data?.todayExam.examMeta ? "available" : "scheduled");
  const completedTasks = data?.studyPlan.tasks.filter((t) => t.completed).length ?? 0;
  const totalTasks = data?.studyPlan.tasks.length ?? 0;

  return (
    <AppShell roleOverride="student">
      {loading ? (
        <BentoSkeleton rows={3} />
      ) : error || !data ? (
        <EmptyState
          icon={<AlertTriangle className="h-6 w-6 text-warning" />}
          title="Dashboard Unavailable"
          description={error || "Unable to load dashboard data."}
          action={<Button onClick={() => void loadDashboard()}>Retry</Button>}
        />
      ) : (
        <div className="space-y-6">
          {/* Welcome + Countdown + Daily Exam Hero Bento Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card variant="aurora" className="lg:col-span-8 p-6 sm:p-7 relative overflow-hidden">
              <div className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full bg-white/10 blur-2xl" />
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 relative z-10">
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center rounded-full bg-white/15 backdrop-blur-md px-3 py-0.5 text-xs font-medium">
                      {data.dateKey} (IST)
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/15 backdrop-blur-md px-3 py-0.5 text-xs font-medium">
                      <Flame className="h-3.5 w-3.5 text-amber-300" />
                      {data.streak.currentStreak}-Day Streak
                    </span>
                  </div>
                  <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight">
                    Welcome back, {data.profile.displayName}
                  </h1>
                  <p className="text-sm text-white/85 max-w-lg">
                    Consistent daily OMR practice builds 180-question stamina. Target score:{" "}
                    <span className="font-mono-tabular font-semibold">{data.profile.targetScore}/720</span>.
                  </p>
                </div>

                {daysUntilNeet !== null && (
                  <div className="rounded-[22px] bg-white/15 backdrop-blur-md border border-white/20 p-4 min-w-[160px] text-center shadow-inner">
                    <p className="text-[11px] uppercase tracking-wider text-white/80">NEET Countdown</p>
                    <p className="font-mono-tabular text-3xl font-bold mt-1">{daysUntilNeet}</p>
                    <p className="text-[11px] text-white/80">days remaining</p>
                  </div>
                )}
              </div>

              {/* XP & Level Strip */}
              <div className="mt-6 pt-4 border-t border-white/20 space-y-2 relative z-10">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">
                    Level {data.levelProgress.level} — {data.levelProgress.title}
                  </span>
                  <span className="font-mono-tabular text-white/85">
                    {data.levelProgress.totalXp} XP • {data.levelProgress.xpRemainingForNextLevel} XP to Lvl{" "}
                    {data.levelProgress.level + 1}
                  </span>
                </div>
                <Progress
                  value={data.levelProgress.progressPercent}
                  className="bg-white/20"
                  barClassName="bg-white"
                />
              </div>
            </Card>

            {/* Daily NEET Examination Card */}
            <Card variant="neu" className="lg:col-span-4 flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Badge
                    variant={
                      examStatus === "completed"
                        ? "success"
                        : examStatus === "grace_period" || examStatus === "awaiting_omr"
                          ? "warning"
                          : "default"
                    }
                  >
                    {examStatus.replace(/_/g, " ").toUpperCase()}
                  </Badge>
                  <span className="text-xs text-muted font-mono-tabular">
                    Skips left: {data.todayExam.skipEligibility.remainingSkips}/3
                  </span>
                </div>
                <CardTitle className="mt-2">Daily Full NEET Exam</CardTitle>
                <CardDescription>
                  180 Questions • 720 Marks • 120m + 30m Grace (Physical OMR)
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {(examStatus === "available" || examStatus === "scheduled") && (
                    <Link href="/student/exams" className="flex-1">
                      <Button className="w-full">
                        <FileText className="h-4 w-4" />
                        Start Exam
                      </Button>
                    </Link>
                  )}
                  {(examStatus === "in_progress" || examStatus === "grace_period") && (
                    <Link href="/student/exams" className="flex-1">
                      <Button className="w-full">
                        <Clock className="h-4 w-4" />
                        Resume Exam
                      </Button>
                    </Link>
                  )}
                  {(examStatus === "awaiting_omr" ||
                    examStatus === "omr_uploaded" ||
                    examStatus === "review_required") && (
                    <Link href="/student/exams/omr" className="flex-1">
                      <Button className="w-full">
                        <Upload className="h-4 w-4" />
                        {examStatus === "review_required" ? "Confirm OMR" : "Upload OMR"}
                      </Button>
                    </Link>
                  )}
                  {examStatus === "completed" && examAttempt && (
                    <Link href={`/student/exams/${examAttempt.id}/results`} className="flex-1">
                      <Button variant="success" className="w-full">
                        <CheckCircle2 className="h-4 w-4" />
                        View Results ({examAttempt.scoreBreakdown?.totalScore}/720)
                      </Button>
                    </Link>
                  )}
                  {data.todayExam.skipEligibility.eligible && (
                    <Button
                      variant="outline"
                      onClick={handleSkipToday}
                      disabled={skipping}
                      title="Skip today's exam"
                    >
                      <SkipForward className="h-4 w-4" />
                      Skip
                    </Button>
                  )}
                </div>
                {!data.todayExam.skipEligibility.eligible && data.todayExam.skipEligibility.reason && (
                  <p className="text-[11px] text-muted">{data.todayExam.skipEligibility.reason}</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Performance KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              {
                label: "Latest Score",
                value: data.metrics.latestScore !== null ? `${data.metrics.latestScore}/720` : "—",
                sub:
                  data.metrics.recentImprovement !== null
                    ? `${data.metrics.recentImprovement >= 0 ? "+" : ""}${data.metrics.recentImprovement} vs prev`
                    : "Take 1st exam",
                icon: FileText,
              },
              {
                label: "Personal Best",
                value: data.metrics.highestScore !== null ? `${data.metrics.highestScore}/720` : "—",
                sub: "All-time mock high",
                icon: Trophy,
              },
              {
                label: "Average Score",
                value: data.metrics.averageScore !== null ? `${data.metrics.averageScore}/720` : "—",
                sub: "Completed exams",
                icon: TrendingUp,
              },
              {
                label: "Weekly Accuracy",
                value:
                  data.metrics.weeklyAccuracy !== null ? `${data.metrics.weeklyAccuracy}%` : "—",
                sub:
                  data.metrics.dailyAccuracy !== null
                    ? `Today: ${data.metrics.dailyAccuracy}%`
                    : "No answers today",
                icon: Target,
              },
              {
                label: "Questions Solved",
                value: String(data.metrics.totalQuestionsAnswered),
                sub: `${Math.round(data.metrics.totalStudySeconds / 60)} mins observed`,
                icon: CheckCircle2,
              },
              {
                label: "Due Review",
                value: `${data.metrics.dueRevisionsCount + data.metrics.dueMistakesCount}`,
                sub: `${data.metrics.dueMistakesCount} mistakes • ${data.metrics.unlockedAchievementsCount} badges`,
                icon: RefreshCw,
              },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <Card key={stat.label} className="p-4 hover:-translate-y-0.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-muted">{stat.label}</p>
                    <Icon className="h-3.5 w-3.5 text-primary/70" />
                  </div>
                  <p className="font-mono-tabular text-xl font-bold mt-1.5">{stat.value}</p>
                  <p className="text-[11px] text-muted mt-1 truncate">{stat.sub}</p>
                </Card>
              );
            })}
          </div>

          {/* Learning Shortcuts */}
          <Card className="p-5">
            <div className="flex items-center justify-between mb-3.5">
              <h2 className="font-heading text-base font-semibold">Learning Shortcuts</h2>
              <Link href="/student/achievements" className="text-xs text-primary hover:underline flex items-center gap-1">
                <Award className="h-3.5 w-3.5" />
                Achievements ({data.metrics.unlockedAchievementsCount})
              </Link>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
              {SHORTCUTS.map((sc) => {
                const Icon = sc.icon;
                return (
                  <Link
                    key={sc.label}
                    href={sc.href}
                    className="group flex flex-col items-center justify-center gap-1.5 rounded-[18px] border border-border bg-secondary/25 hover:bg-secondary/60 hover:border-primary/40 hover:-translate-y-0.5 p-3 text-center transition-all duration-150"
                  >
                    <div className="h-8 w-8 rounded-[10px] bg-primary/10 text-primary group-hover:bg-primary group-hover:text-white flex items-center justify-center transition-colors">
                      <Icon className="h-4 w-4" />
                    </div>
                    <span className="text-xs font-medium">{sc.label}</span>
                  </Link>
                );
              })}
            </div>
          </Card>

          {/* Analytics & AI Study Planner Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-primary" />
                  Exam Score Trajectory & Subject Mastery
                </CardTitle>
                <CardDescription>Real observed scores across completed full NEET mocks</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {data.recentExamScores.length > 0 ? (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={data.recentExamScores}>
                        <defs>
                          <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#6C44D9" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#6C44D9" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 720]} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Area
                          type="monotone"
                          dataKey="score"
                          stroke="#6C44D9"
                          strokeWidth={2.5}
                          fill="url(#scoreGrad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="rounded-[18px] border border-dashed border-border p-8 text-center text-sm text-muted">
                    Complete your first Daily Full NEET Examination to chart your 720-mark progression here.
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {Object.entries(data.subjectMastery).map(([subject, stat]) => (
                    <div key={subject} className="rounded-[16px] bg-secondary/25 border border-border/60 p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-medium">
                        <span>{subject}</span>
                        <span className="font-mono-tabular text-primary">{stat.masteryPercent}%</span>
                      </div>
                      <Progress value={stat.masteryPercent} />
                      <p className="text-[11px] text-muted">{stat.attempted} Qs attempted</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* AI Study Planner */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Today&apos;s AI Study Plan
                  </CardTitle>
                  <Badge variant="outline" className="font-mono-tabular">
                    {completedTasks}/{totalTasks}
                  </Badge>
                </div>
                <CardDescription>{data.studyPlan.summary}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.studyPlan.tasks.map((task) => (
                  <div
                    key={task.id}
                    className={`flex items-start gap-3 rounded-[16px] border p-3 transition-colors ${
                      task.completed
                        ? "border-success/30 bg-success/5"
                        : "border-border bg-card/70 hover:border-primary/35"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={task.completed}
                      onChange={(e) => void toggleStudyTask(task.id, e.target.checked)}
                      aria-label={`Mark ${task.title} complete`}
                      className="mt-1 h-4 w-4 rounded accent-primary cursor-pointer"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        {task.href ? (
                          <Link
                            href={task.href}
                            className={`text-sm font-medium hover:text-primary ${
                              task.completed ? "line-through text-muted" : ""
                            }`}
                          >
                            {task.title}
                          </Link>
                        ) : (
                          <p
                            className={`text-sm font-medium ${
                              task.completed ? "line-through text-muted" : ""
                            }`}
                          >
                            {task.title}
                          </p>
                        )}
                        <span className="text-[11px] font-mono-tabular text-muted shrink-0">
                          {task.estimatedMinutes}m
                        </span>
                      </div>
                      <p className="text-xs text-muted mt-0.5">{task.subtitle}</p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}
