"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BentoSkeleton, PageHeader } from "@/components/ui/page-primitives";
import { Button } from "@/components/ui/button";
import type { AnswerCounts, DailyAnswerReport } from "@/lib/student/attempt-history";
import type { ExamPaperMode, SubjectName } from "@/types/domain";

interface AnalyticsPayload {
  days: DailyAnswerReport[];
  subjects: Array<AnswerCounts & { subject: SubjectName; attempted: number; accuracy: number | null }>;
  mocks: Array<{ date: string; score: number; paperMode: ExamPaperMode | null }>;
  unclassifiedQuizzes: number;
  weakChapters: Array<{ chapterName: string; subject: SubjectName; masteryPercent: number }>;
}

const graphAxis = { fontSize: 11, fill: "currentColor" };
const shortDate = (date: string) => date.slice(5);

export default function StudentAnalyticsPage() {
  const { profile, loading } = useAuth();
  const load = useAuthFetch();
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [daysShown, setDaysShown] = useState(14);

  useEffect(() => {
    if (!profile) return;
    const controller = new AbortController();
    void load<AnalyticsPayload>("/api/student/analytics", { signal: controller.signal }).then((payload) => {
      if (!controller.signal.aborted) setData(payload);
    }).catch((error: Error) => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [load, profile, retry]);

  const days = data?.days.slice(-daysShown) ?? [];
  const today = days.at(-1);
  const measured = (data?.subjects ?? []).filter((row) => row.accuracy !== null).sort((a, b) => b.accuracy! - a.accuracy!);
  const best = measured[0];
  const weakest = measured.at(-1);
  const canRank = Boolean(best && weakest && best.accuracy !== weakest.accuracy);
  const equalAccuracy = measured.length > 1 && !canRank;

  return <AppShell roleOverride="student"><div className="space-y-5">
    <PageHeader title="Analytics & Daily Report" description="Track answered questions, mistakes, and subject performance across saved quizzes and full mocks." />
    <div className="flex flex-wrap gap-4 text-sm font-semibold text-primary">
      <Link href="/student/history?kind=quiz" className="underline">Quiz history</Link>
      <Link href="/student/history?kind=exam" className="underline">Full NEET test history</Link>
    </div>
    {!loading && !profile ? <Link href="/login" className="underline">Sign in to view your report</Link>
      : error ? <Card className="space-y-3 p-4"><p role="alert">{error}</p><Button onClick={() => { setError(""); setRetry(retry + 1); }}>Retry</Button></Card>
      : !data ? <BentoSkeleton rows={2} /> : <>
        <Card>
          <CardHeader className="flex flex-wrap justify-between gap-3 sm:flex-row">
            <div><CardTitle>Daily question report</CardTitle><CardDescription>{today?.questionsAnswered ?? 0} answered today · {today?.correct ?? 0} correct · {today?.incorrect ?? 0} wrong · {today?.unanswered ?? 0} blank</CardDescription></div>
            <label className="self-start text-sm">Date range <select className="rounded-lg border border-border bg-card p-2" value={daysShown} onChange={(e) => setDaysShown(Number(e.target.value))}>
              <option value={7}>7 days</option><option value={14}>14 days</option><option value={35}>35 days</option>
            </select></label>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm tabular-nums">
              <thead><tr>{["Date (IST)", "Quiz answered", "Mock answered", "Total answered", "Correct", "Mistakes", "Blank"].map((label) => <th key={label} scope="col" className="pb-2 pr-3">{label}</th>)}</tr></thead>
              <tbody>{[...days].reverse().map((day) => <tr key={day.dateKey} className="border-t border-border">
                <th scope="row" className="py-2 pr-3">{day.dateKey}</th><td>{day.quizAnswered}</td><td>{day.examAnswered}</td><td className="font-semibold">{day.questionsAnswered}</td><td>{day.correct}</td><td>{day.incorrect}</td><td>{day.unanswered}</td>
              </tr>)}</tbody>
            </table>
            <p className="mt-3 text-xs text-muted">Includes scored results only. Quizzes count on the submission date and mocks on the test date.</p>
          </CardContent>
        </Card>
        <div className="grid gap-5 xl:grid-cols-2">
          <Card><CardHeader><CardTitle>Questions answered per day</CardTitle></CardHeader><CardContent className="min-w-0 h-64">
            <ResponsiveContainer width="100%" height="100%"><LineChart data={days}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} /><XAxis dataKey="dateKey" tickFormatter={shortDate} tick={graphAxis} /><YAxis allowDecimals={false} tick={graphAxis} width={36} /><Tooltip />
              <Line type="linear" dataKey="questionsAnswered" name="Answered" stroke="#8b5cf6" strokeWidth={2.5} dot={false} />
            </LineChart></ResponsiveContainer>
          </CardContent></Card>
          <Card><CardHeader><CardTitle>Correct answers vs mistakes</CardTitle></CardHeader><CardContent className="min-w-0 h-64">
            <ResponsiveContainer width="100%" height="100%"><BarChart data={days}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} /><XAxis dataKey="dateKey" tickFormatter={shortDate} tick={graphAxis} /><YAxis allowDecimals={false} tick={graphAxis} width={36} /><Tooltip /><Legend />
              <Bar dataKey="correct" name="Correct" fill="#13876c" /><Bar dataKey="incorrect" name="Mistakes" fill="#df716d" />
            </BarChart></ResponsiveContainer>
          </CardContent></Card>
        </div>
        <Card><CardHeader><CardTitle>Overall subject performance</CardTitle>
          <CardDescription>{canRank ? `Strongest so far: ${best.subject}. Needs the most practice: ${weakest!.subject}.` : equalAccuracy ? "Subjects with scored answers currently have the same accuracy." : "Answer questions in more subjects to compare performance."}</CardDescription>
        </CardHeader><CardContent className="overflow-x-auto">
          <table className="min-w-[29rem] w-full text-left text-sm tabular-nums">
            <thead><tr>{["Subject", "Answered", "Correct", "Mistakes", "Blank", "Accuracy"].map((label) => <th key={label} scope="col" className="pr-4 pb-2">{label}</th>)}</tr></thead>
            <tbody>{data.subjects.map((item) => <tr key={item.subject} className="border-t border-border">
              <th scope="row" className="py-2">{item.subject}</th><td>{item.attempted}</td><td>{item.correct}</td><td>{item.incorrect}</td><td>{item.unanswered}</td><td>{item.accuracy === null ? "No answers" : `${item.accuracy.toFixed(1)}%`}</td>
            </tr>)}</tbody>
          </table>
          {data.unclassifiedQuizzes > 0 && <p className="mt-3 text-xs text-muted">{data.unclassifiedQuizzes} older mixed {data.unclassifiedQuizzes === 1 ? "quiz has" : "quizzes have"} no reliable subject breakdown. Their totals still appear in the daily report.</p>}
        </CardContent></Card>
        <div className="grid gap-5 xl:grid-cols-2">
          <Card><CardHeader><CardTitle>Full mock scores</CardTitle><CardDescription>Recent completed tests · out of 720</CardDescription></CardHeader><CardContent className="min-w-0 h-64">
            {data.mocks.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={data.mocks}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} /><XAxis dataKey="date" tickFormatter={shortDate} tick={graphAxis} /><YAxis domain={[(min: number) => Math.min(0, min), 720]} tick={graphAxis} /><ReferenceLine y={0} stroke="currentColor" opacity={0.3} /><Tooltip />
              <Bar dataKey="score" name="Marks" fill="#8b5cf6" />
            </BarChart></ResponsiveContainer> : <p className="text-sm text-muted">No scored full mocks yet.</p>}
          </CardContent></Card>
          <Card><CardHeader><CardTitle>Chapters to revisit</CardTitle></CardHeader><CardContent>
            {data.weakChapters.length ? <ul className="divide-y divide-border text-sm">{data.weakChapters.map((chapter) => <li key={`${chapter.subject}:${chapter.chapterName}`} className="flex justify-between gap-3 py-2"><span>{chapter.chapterName} <span className="text-muted">{chapter.subject}</span></span><span>{chapter.masteryPercent}%</span></li>)}</ul>
              : <p className="text-sm text-muted">No chapter mastery recorded yet.</p>}
          </CardContent></Card>
        </div>
      </>}
  </div></AppShell>;
}
