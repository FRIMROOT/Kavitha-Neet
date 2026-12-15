"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { BentoSkeleton, PageHeader } from "@/components/ui/page-primitives";
import type { AttemptHistoryRow } from "@/lib/student/attempt-history";

const statusLabels: Record<string, string> = {
  completed: "Completed", not_submitted: "Not submitted", in_progress: "In progress", grace_period: "In grace period",
  awaiting_omr: "Awaiting OMR", review_required: "OMR review required", omr_uploaded: "OMR uploaded", recognizing: "Reading OMR",
  evaluating: "Scoring", skipped: "Skipped", missed: "Missed", excused: "Excused", failed: "Failed", available: "Not started",
  scheduled: "Scheduled",
};

export default function HistoryPage() {
  return <Suspense fallback={<BentoSkeleton rows={1} />}><HistoryTabs /></Suspense>;
}

function HistoryTabs() {
  const kind = useSearchParams().get("kind") === "exam" ? "exam" : "quiz";
  return <AppShell roleOverride="student"><div className="space-y-5">
    <PageHeader title="Test History" description="Review your saved quiz and full NEET mock attempts." />
    <nav aria-label="Test type" className="flex flex-wrap gap-3">
      <Link href="/student/history?kind=quiz" aria-current={kind === "quiz" ? "page" : undefined} className={`rounded-xl border px-4 py-2 ${kind === "quiz" ? "border-primary bg-primary/15 font-semibold" : "border-border"}`}>Quizzes</Link>
      <Link href="/student/history?kind=exam" aria-current={kind === "exam" ? "page" : undefined} className={`rounded-xl border px-4 py-2 ${kind === "exam" ? "border-primary bg-primary/15 font-semibold" : "border-border"}`}>Full NEET tests</Link>
    </nav>
    <AttemptList key={kind} kind={kind} />
  </div></AppShell>;
}

function AttemptList({ kind }: { kind: "quiz" | "exam" }) {
  const { profile, loading } = useAuth();
  const load = useAuthFetch();
  const [rows, setRows] = useState<AttemptHistoryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState(0);
  useEffect(() => {
    if (!profile) return;
    const controller = new AbortController();
    void load<{ rows: AttemptHistoryRow[] }>(`/api/student/history?kind=${kind}`, { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setRows(result.rows);
    }).catch((error: Error) => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [kind, load, profile, retry]);

  if (!loading && !profile) return <Link href="/login" className="underline">Sign in to view saved attempts</Link>;
  if (error) return <Card className="space-y-3 p-4"><p role="alert">{error}</p><Button onClick={() => { setError(null); setRetry(retry + 1); }}>Retry</Button></Card>;
  if (!rows) return <BentoSkeleton rows={1} />;
  if (!rows.length) return <Card className="p-4 text-sm text-muted">No {kind === "quiz" ? "quiz" : "full NEET mock"} attempts recorded yet.</Card>;
  const pageSize = 12;
  const visible = rows.slice(page * pageSize, (page + 1) * pageSize);
  return <>
    <div className="grid gap-3">
      {visible.map((row) => {
        const review = row.counts ? `/student/${kind === "quiz" ? "quizzes" : "exams"}/${encodeURIComponent(row.id)}/results` : null;
        const omr = kind === "exam" && ["awaiting_omr", "review_required", "omr_uploaded"].includes(row.status);
        return <Card className="grid gap-3 p-4 md:grid-cols-[1.35fr_1fr_auto] md:items-center" key={row.id}>
          <div><p className="font-semibold">{row.label}</p><div className="mt-1 flex flex-wrap gap-2 items-center text-sm text-muted"><span>{row.date || "Date unavailable"}</span><Badge variant="outline">{statusLabels[row.status] ?? row.status}</Badge></div></div>
          {row.counts ? <dl className="grid grid-cols-3 gap-2 text-sm">
            <div><dt className="text-muted">Answered</dt><dd>{row.counts.correct + row.counts.incorrect}</dd></div>
            <div><dt className="text-muted">Blank</dt><dd>{row.counts.unanswered}</dd></div>
            <div><dt className="text-muted">Score</dt><dd className="font-semibold">{row.score} / {row.maxScore}</dd></div>
          </dl> : <p className="text-sm text-muted">{["not_submitted", "skipped", "missed", "excused"].includes(row.status) ? "No submitted answers to score." : "Answer counts and score unavailable until grading."}</p>}
          {review ? <Link className="text-sm font-semibold text-primary underline" href={review}>Open result<span className="sr-only"> {row.date}</span></Link>
            : omr ? <Link className="text-sm font-semibold text-primary underline" href={`/student/exams/omr?attemptId=${encodeURIComponent(row.id)}`}>Finish OMR</Link>
              : kind === "exam" && ["in_progress", "grace_period"].includes(row.status) ? <Link className="text-sm font-semibold text-primary underline" href="/student/exams">Resume mock</Link> : null}
        </Card>;
      })}
    </div>
    {rows.length > pageSize && <div className="flex items-center justify-between gap-3">
      <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
      <p className="text-sm text-muted">{page * pageSize + 1}–{Math.min((page + 1) * pageSize, rows.length)} of {rows.length}</p>
      <Button variant="outline" disabled={(page + 1) * pageSize >= rows.length} onClick={() => setPage(page + 1)}>Next</Button>
    </div>}
  </>;
}
