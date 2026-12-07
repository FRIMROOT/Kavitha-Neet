"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface AnalyticsPayload {
  subjectMastery: Record<string, { attempted: number; correct: number; masteryPercent: number }>;
  recentExamScores: Array<{ date: string; score: number; accuracy: number }>;
  dailyActivity: Array<{ dateKey: string; questionsAnswered?: number; xpEarned?: number }>;
  weakChapters: Array<{ chapterName: string; subject: string; masteryPercent: number }>;
}

export default function StudentAnalyticsPage() {
  const router = useRouter();
  const { profile, loading: authLoading } = useAuth();
  const authFetch = useAuthFetch();
  const [data, setData] = useState<AnalyticsPayload | null>(null);

  useEffect(() => {
    if (!authLoading && !profile) router.replace("/login");
    if (profile) {
      void authFetch<AnalyticsPayload>("/api/student/dashboard").then(setData).catch(() => {});
    }
  }, [authLoading, profile, router, authFetch]);

  const radarData = data
    ? Object.entries(data.subjectMastery).map(([subject, stat]) => ({
        subject,
        mastery: stat.masteryPercent,
      }))
    : [];

  return (
    <AppShell roleOverride="student">
      <div className="space-y-6">
        <div>
          <Badge variant="default">Real Performance Telemetry</Badge>
          <h1 className="font-heading text-3xl font-bold mt-2">Analytics & Mastery</h1>
          <p className="text-sm text-muted mt-1">
            All metrics reflect observed examinations, quizzes, and study activity—no synthetic rank predictions.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle>Score & Accuracy Trend</CardTitle>
              <CardDescription>Full 720-mark mock examination history</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              {data?.recentExamScores.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.recentExamScores}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 720]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="score" stroke="#6C44D9" strokeWidth={2.5} />
                  </LineChart>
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
              <CardTitle>Subject Mastery Radar</CardTitle>
              <CardDescription>Physics • Chemistry • Botany • Zoology</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData}>
                  <PolarGrid />
                  <PolarAngleAxis dataKey="subject" tick={{ fontSize: 12 }} />
                  <Radar dataKey="mastery" stroke="#6C44D9" fill="#9671F6" fillOpacity={0.45} />
                  <Tooltip />
                </RadarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-6">
            <CardHeader>
              <CardTitle>35-Day Study Activity Heatmap</CardTitle>
              <CardDescription>Questions solved per day</CardDescription>
            </CardHeader>
            <CardContent>
              {data?.dailyActivity.length ? (
                <div className="grid grid-cols-7 gap-2">
                  {data.dailyActivity.map((d) => {
                    const count = d.questionsAnswered || 0;
                    const intensity =
                      count >= 120
                        ? "bg-[#4B2E83] text-white"
                        : count >= 40
                          ? "bg-[#6C44D9] text-white"
                          : count > 0
                            ? "bg-[#BCA6FF] text-[#25183E]"
                            : "bg-secondary/40 text-muted";
                    return (
                      <div
                        key={d.dateKey}
                        title={`${d.dateKey}: ${count} Qs, ${d.xpEarned || 0} XP`}
                        className={`rounded-lg p-2 text-center text-[10px] font-mono-tabular ${intensity}`}
                      >
                        <div>{d.dateKey.slice(5)}</div>
                        <div className="font-bold">{count}</div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-muted text-center py-8">No daily activity logged yet.</p>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-6">
            <CardHeader>
              <CardTitle>Lowest Mastery Chapters</CardTitle>
              <CardDescription>Sorted by observed accuracy percentage</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              {data?.weakChapters.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.weakChapters} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <YAxis dataKey="chapterName" type="category" width={140} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="masteryPercent" fill="#9671F6" radius={[0, 8, 8, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-sm text-muted text-center py-20">
                  Attempt practice tests or mock exams to unlock chapter mastery insights.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
