"use client";
import { Badge } from "@/components/ui/badge";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Maximize2,
  Minimize2,
  Printer,
  SkipForward,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { QuestionDetails, QuestionOptionContent } from "@/components/questions/question-details";
import { MathText } from "@/components/question-paper/math-text";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { BentoSkeleton, PageHeader } from "@/components/ui/page-primitives";
import { WeeklyMockSummary } from "@/components/student/weekly-mock-reminder";
import type { ExamAttemptRecord, ExamPaperQuestion } from "@/types/domain";
import type { TrainingInventoryGap } from "@/lib/scheduling/training-blueprint";

interface TodayExamPayload {
  dateKey: string;
  weekKey: string;
  trainingGaps?: TrainingInventoryGap[];
  preparationStatus?: "preparing" | "ready" | "waiting_for_questions" | "failed";
  freshPaperPending?: boolean;
  skipEligibility: {
    eligible: boolean;
    reason?: string;
    remainingSkips: number;
    isSunday: boolean;
  };
  attempt: ExamAttemptRecord | null;
  timing: {
    status: string;
    remainingMainSeconds: number;
    remainingTotalSeconds: number;
    isGracePeriod: boolean;
    isExpired: boolean;
  } | null;
  examMeta: {
    id: string;
    assignedDate: string;
    bookletCode: string;
    paperMode: "fresh_benchmark" | "revision" | null;
    reusedQuestionCount: number;
    omrTemplateVersion: string;
    totalQuestions: number;
    totalMarks: number;
    mainDurationMinutes: number;
    graceDurationMinutes: number;
    isReserve: boolean;
  } | null;
  questions: ExamPaperQuestion[] | null;
}

const EXAM_STATUS_TIMEOUT_MS = 12_000;

function formatHHMMSS(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function DailyExaminationPage() {
  const router = useRouter();
  const { profile, loading: authLoading, getIdToken } = useAuth();
  const authFetch = useAuthFetch();
  const [data, setData] = useState<TodayExamPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Paper controls
  const [zoomPercent, setZoomPercent] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [jumpQ, setJumpQ] = useState("");
  const [tickNowMs, setTickNowMs] = useState(() => Date.now());
  const paperRootRef = useRef<HTMLDivElement | null>(null);
  const expiredTriggeredRef = useRef(false);

  const loadState = useCallback(async (signal?: AbortSignal) => {
    const timeout = AbortSignal.timeout(EXAM_STATUS_TIMEOUT_MS);
    const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const showTimeout = () => {
      if (signal?.aborted) return;
      setError("Daily Exam is taking longer than expected. Tap Retry to check again.");
      setLoading(false);
    };
    timeout.addEventListener("abort", showTimeout, { once: true });
    try {
      const res = await authFetch<TodayExamPayload>("/api/exams/today", { signal: requestSignal });
      if (!requestSignal.aborted) {
        setData(res);
        return res;
      }
    } catch (err) {
      if (!requestSignal.aborted) setError(err instanceof Error ? err.message : "Failed to load examination.");
    } finally {
      timeout.removeEventListener("abort", showTimeout);
      if (!requestSignal.aborted) setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    if (!authLoading && !profile) {
      router.replace("/login");
      return;
    }
    if (!profile) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void loadState(controller.signal);
    });
    return () => controller.abort();
  }, [authLoading, profile, router, loadState]);

  const attempt = data?.attempt;
  const omrHref = attempt ? `/student/exams/omr?attemptId=${encodeURIComponent(attempt.id)}` : "/student/exams/omr";
  const preparationDate = data && !data.examMeta && !attempt ? data.dateKey : null;
  const autoPreparationDate = useRef<string | null>(null);

  const requestPreparation = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await authFetch<{ status: string }>("/api/exams/prepare", {
        method: "POST", body: "{}", signal,
      });
      if (response.status === "preparing") {
        await new Promise<void>((resolve) => setTimeout(resolve, 5_000));
        if (signal?.aborted) return;
        const state = await loadState(signal);
        if (state?.preparationStatus === "preparing") {
          await new Promise<void>((resolve) => setTimeout(resolve, 12_000));
        }
      }
    } catch {
      // The status endpoint reports the last saved attempt to prepare a paper.
    }
    if (!signal?.aborted) await loadState(signal);
  }, [authFetch, loadState]);

  useEffect(() => {
    if (!preparationDate || autoPreparationDate.current === preparationDate) return;
    autoPreparationDate.current = preparationDate;
    const controller = new AbortController();
    void requestPreparation(controller.signal);
    return () => controller.abort();
  }, [preparationDate, requestPreparation]);

  const isActivePaper =
    attempt?.status === "in_progress" || attempt?.status === "grace_period";

  // Server-deadline driven 1-second timer tick
  useEffect(() => {
    if (!isActivePaper || !attempt?.mainDeadline || !attempt?.finalDeadline) return;

    const timer = setInterval(() => {
      const now = Date.now();
      setTickNowMs(now);
      const finalMs = new Date(attempt.finalDeadline!).getTime();
      if (now >= finalMs && !expiredTriggeredRef.current) {
        expiredTriggeredRef.current = true;
        void authFetch("/api/exams/today", { signal: AbortSignal.timeout(EXAM_STATUS_TIMEOUT_MS) })
          .catch(() => undefined)
          .finally(() => router.replace(omrHref));
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [isActivePaper, attempt?.mainDeadline, attempt?.finalDeadline, authFetch, router, omrHref]);

  useEffect(() => {
    if (attempt?.status === "awaiting_omr" || attempt?.status === "review_required") {
      router.replace(omrHref);
    }
  }, [attempt?.status, router, omrHref]);

  const handleStartExam = async () => {
    try {
      setActionBusy(true);
      await authFetch("/api/exams/start", {
        method: "POST",
        body: JSON.stringify({ examId: data?.examMeta?.id }),
      });
      window.dispatchEvent(new Event("weekly-mock-updated"));
      await loadState();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Unable to start examination.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleFinishEarly = async () => {
    if (!attempt) return;
    if (!confirm("Finish examination now and proceed to upload your OMR response sheet?")) return;
    try {
      setActionBusy(true);
      await authFetch("/api/exams/finish", {
        method: "POST",
        body: JSON.stringify({ attemptId: attempt.id }),
      });
      window.dispatchEvent(new Event("weekly-mock-updated"));
      router.push(omrHref);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to finish exam.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleSkipExam = async () => {
    if (!confirm("Use 1 weekly skip for today's NEET examination?")) return;
    try {
      setActionBusy(true);
      await authFetch("/api/exams/skip", { method: "POST", body: JSON.stringify({}) });
      await loadState();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Cannot skip today's exam.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleDownloadOMR = async () => {
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch(`/api/exams/omr/pdf?examId=${data?.examMeta?.id || ""}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Unable to generate OMR PDF");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `NEET_Sprint_OMR_${data?.dateKey || "sheet"}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to download OMR sheet.");
    }
  };

  const handleDownloadPaperPdf = async () => {
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch(`/api/exams/pdf?examId=${data?.examMeta?.id || ""}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Unable to generate Question Paper PDF");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `NEET_Paper_${data?.dateKey || "booklet"}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to download question paper PDF.");
    }
  };

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement && paperRootRef.current) {
      await paperRootRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const jumpToQuestion = (qNum: number) => {
    const el = document.getElementById(`exam-q-${qNum}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  // Active Exam Distraction-Free Paper View
  if (isActivePaper && data?.questions && attempt?.mainDeadline && attempt?.finalDeadline) {
    const mainMs = new Date(attempt.mainDeadline).getTime();
    const finalMs = new Date(attempt.finalDeadline).getTime();
    const inGrace = tickNowMs >= mainMs;
    const displaySeconds = inGrace
      ? Math.max(0, Math.floor((finalMs - tickNowMs) / 1000))
      : Math.max(0, Math.floor((mainMs - tickNowMs) / 1000));

    const subjectStarts: Record<string, number> = {
      Physics: 1,
      Chemistry: 46,
      Botany: 91,
      Zoology: 136,
    };

    return (
      <AppShell distractionFree>
        <div ref={paperRootRef} className="min-h-screen bg-[#F9F8FC] dark:bg-[#100D20] text-foreground">
          {/* Fixed Examination Control Bar */}
          <header className="no-print sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur-md px-4 py-3 shadow-sm">
            <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`px-3.5 py-1.5 rounded-[12px] font-mono-tabular font-bold text-base flex items-center gap-2 ${
                    inGrace
                      ? "bg-error text-white animate-pulse"
                      : "bg-primary text-white"
                  }`}
                >
                  <Clock className="h-4 w-4" />
                  <span>{formatHHMMSS(displaySeconds)}</span>
                  <span className="text-[11px] uppercase font-sans tracking-wide opacity-90">
                    {inGrace ? "GRACE" : "MAIN"}
                  </span>
                </div>

                <div className="hidden md:flex items-center gap-1.5">
                  {Object.entries(subjectStarts).map(([subj, qStart]) => (
                    <Button
                      key={subj}
                      variant="outline"
                      size="sm"
                      onClick={() => jumpToQuestion(qStart)}
                    >
                      {subj} (Q{qStart})
                    </Button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="hidden sm:flex items-center gap-1">
                  <Input
                    type="number"
                    min={1}
                    max={180}
                    placeholder="Q#"
                    value={jumpQ}
                    onChange={(e) => setJumpQ(e.target.value)}
                    className="w-16 h-8 text-xs px-2"
                    aria-label="Jump to question number"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const n = Number(jumpQ);
                      if (n >= 1 && n <= 180) jumpToQuestion(n);
                    }}
                  >
                    Go
                  </Button>
                </div>

                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setZoomPercent((z) => Math.max(85, z - 10))}
                  aria-label="Zoom out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </Button>
                <span className="text-xs font-mono-tabular w-10 text-center">{zoomPercent}%</span>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setZoomPercent((z) => Math.min(135, z + 10))}
                  aria-label="Zoom in"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </Button>

                <Button variant="outline" size="icon" className="h-8 w-8" onClick={toggleFullscreen} aria-label="Toggle fullscreen">
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                </Button>

                <Button variant="outline" size="sm" onClick={handleDownloadPaperPdf}>
                  <Printer className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Paper PDF</span>
                </Button>

                <Button size="sm" onClick={handleFinishEarly} disabled={actionBusy}>
                  <Upload className="h-3.5 w-3.5" />
                  Finish & Upload OMR
                </Button>
              </div>
            </div>

            {inGrace && (
              <div className="max-w-[1440px] mx-auto mt-2 rounded-[12px] bg-error/12 border border-error/40 px-3 py-2 text-xs font-medium text-error flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Main 120-minute time has ended. You are in the automatic 30-minute Grace Period. At 150 minutes, this booklet will lock and redirect to OMR upload.
                </span>
              </div>
            )}
          </header>

          {/* Distraction-Free 180-Question Booklet */}
          <main className="max-w-[1320px] mx-auto p-4 sm:p-8">
            <div
              className="exam-paper-surface rounded-[16px] p-6 sm:p-10 font-paper shadow-sm"
              style={{ fontSize: `${zoomPercent}%` }}
            >
              {/* Booklet Header */}
              <div className="border-b-2 border-current pb-4 mb-6 flex flex-wrap justify-between gap-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                    NEET (UG) DAILY MOCK EXAMINATION
                  </h1>
                  <p className="text-xs opacity-75 mt-1 font-sans">
                    {data.examMeta?.paperMode === "revision" ? "Revision mock" : data.examMeta?.paperMode === "fresh_benchmark" ? "Fresh benchmark" : "Archived mock"} • Booklet {data.examMeta?.bookletCode} • Date:{" "}
                    {data.dateKey}
                  </p>
                </div>
                <div className="text-right font-sans text-xs space-y-0.5">
                  <p className="font-semibold">Max Marks: 720 (+4 / -1 / 0)</p>
                  <p>180 Questions • Mark answers ONLY on your printed OMR sheet</p>
                </div>
              </div>

              {/* Instructions Box */}
              <div className="rounded-[10px] border border-current/25 p-3 mb-8 text-xs font-sans space-y-1 opacity-85">
                <p className="font-semibold">Examination Rules:</p>
                <p>
                  1. All 180 questions are displayed continuously. Options are non-interactive—darken bubble 1, 2, 3, or 4 on your physical printed A4 OMR sheet.
                </p>
                <p>
                  2. Main duration: 120 minutes. Automatic grace period: 30 minutes. Paper locks at 150 minutes.
                </p>
              </div>

              {/* Two-column Desktop / Single-column Mobile Continuous Question Flow */}
              <div className="lg:columns-2 lg:gap-10 space-y-6">
                {data.questions.map((q, idx) => {
                  const prevSubject = idx > 0 ? data.questions![idx - 1].subject : null;
                  const showSubjectHeader = q.subject !== prevSubject;
                  return (
                    <div key={q.id} id={`exam-q-${q.questionNumber}`} className="break-inside-avoid">
                      {showSubjectHeader && (
                        <div className="mb-4 mt-2 border-y-2 border-current py-1.5 px-2 font-sans text-sm font-bold uppercase tracking-wider bg-black/5 dark:bg-white/5">
                          Section: {q.subject}
                        </div>
                      )}

                      <article className="pb-5 mb-4 border-b border-current/15">
                        <div className="flex items-start gap-2.5">
                          <span className="font-mono-tabular font-bold text-sm shrink-0 mt-0.5">
                            {q.questionNumber}.
                          </span>
                          <div className="flex-1 space-y-2">
                            <div className="leading-relaxed text-[15px]">
                              <MathText text={q.stem} />
                            </div>
                            <QuestionDetails question={q} />

                            {/* Non-clickable physical OMR options */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 pt-1 pointer-events-none select-text">
                              {q.options.map((opt) => (
                                <div key={opt.index} className="flex items-start gap-2 text-[14px]">
                                  <span className="font-mono-tabular font-semibold shrink-0">
                                    ({opt.index})
                                  </span>
                                  <QuestionOptionContent option={opt} />
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </article>
                    </div>
                  );
                })}
              </div>
            </div>
          </main>
        </div>
      </AppShell>
    );
  }

  // Pre-exam Lobby / Completed / Skipped View
  return (
    <AppShell roleOverride="student">
      <div className="max-w-5xl mx-auto space-y-6">
        <PageHeader
          badge={`Daily Full NEET Mock • ${data?.dateKey || "Today"}`}
          title="Daily NEET Examination Hub"
          description="Print the one-page A4 OMR sheet, open the 120-minute booklet with 30 minutes of grace, then upload a photo of your marked sheet."
        />
        <Link href="/student/history?kind=exam" className="inline-block text-sm font-semibold text-primary underline">Full NEET test history</Link>
        <WeeklyMockSummary />

        {loading ? (
          <div aria-busy="true">
            <p role="status" className="mb-3 text-sm text-muted">Checking today&apos;s booklet…</p>
            <BentoSkeleton rows={1} />
          </div>
        ) : error ? (
          <Card className="p-8 text-center space-y-3">
            <AlertTriangle className="h-8 w-8 text-warning mx-auto" />
            <p role="alert" className="text-sm text-error">{error}</p>
            <Button onClick={() => {
              setLoading(true);
              setError(null);
              void loadState();
            }}>Retry</Button>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
            <Card className="md:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <FileText className="h-5 w-5 text-primary" />
                  Examination Blueprint
                </CardTitle>
                <CardDescription>
                  {data?.examMeta
                    ? `Booklet ${data.examMeta.bookletCode} is ready. Your timer begins when you tap Start.`
                    : data?.preparationStatus === "preparing" ? "Checking the question bank for a fresh mock. You can come back later."
                    : data?.preparationStatus === "failed" ? "The fresh mock could not be prepared yet. Check again when you’re ready."
                    : data?.freshPaperPending || data?.preparationStatus === "waiting_for_questions"
                      ? "A fresh full mock needs more validated questions. You can practise while it’s being prepared."
                      : "Checking for an unused 180-question booklet."}
                </CardDescription>
                {data?.examMeta?.paperMode === "revision" && (
                  <p className="text-sm text-muted"><strong>Revision mock.</strong> Includes {data.examMeta.reusedQuestionCount} previously assigned questions.</p>
                )}
                {data?.examMeta?.paperMode === "fresh_benchmark" && <Badge>Fresh benchmark</Badge>}
              </CardHeader>
              <CardContent className="space-y-4">
                {!!data?.trainingGaps?.length && (
                  <details className="rounded-xl border border-border p-3 text-sm">
                    <summary className="cursor-pointer font-semibold">Question bank gaps by level</summary>
                    <ul className="mt-2 space-y-1 text-muted">
                      {data.trainingGaps.map((gap) => (
                        <li key={`${gap.subject}-${gap.level}`}>{gap.subject} L{gap.level} · {gap.available} of {gap.needed} available</li>
                      ))}
                    </ul>
                  </details>
                )}
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-[16px] bg-secondary/30 p-3">
                    <p className="text-xs text-muted">Questions</p>
                    <p className="font-mono-tabular font-bold text-lg">180 MCQs</p>
                    <p className="text-[11px] text-muted">45 Phy • 45 Chem • 90 Bio</p>
                  </div>
                  <div className="rounded-[16px] bg-secondary/30 p-3">
                    <p className="text-xs text-muted">Fixed Timer</p>
                    <p className="font-mono-tabular font-bold text-lg">120m + 30m</p>
                    <p className="text-[11px] text-muted">Auto-locks at 150 mins</p>
                  </div>
                </div>

                {attempt?.status === "completed" ? (
                  <div className="rounded-[16px] border border-success/40 bg-success/10 p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-success flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4" />
                        Today&apos;s Exam Completed
                      </p>
                      <p className="text-xs text-muted mt-0.5">
                        Score: {attempt.scoreBreakdown?.totalScore}/720
                      </p>
                    </div>
                    <Button onClick={() => router.push(`/student/exams/${attempt.id}/results`)}>
                      View Results
                    </Button>
                  </div>
                ) : attempt?.status === "skipped" ? (
                  <div className="rounded-[16px] border border-border bg-secondary/30 p-4">
                    <p className="font-semibold">Today&apos;s Examination Was Skipped</p>
                    <p className="text-xs text-muted mt-1">
                      Weekly skips remaining: {data?.skipEligibility.remainingSkips}/3. Resets Monday 12:00 AM IST.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-3">
                    {data?.examMeta ? (
                      <Button size="lg" onClick={handleStartExam} disabled={actionBusy} className="flex-1">
                        {actionBusy ? "Starting..." : "Start 120-Min Examination"}
                      </Button>
                    ) : (
                      <>
                        <Button size="lg" variant="outline" onClick={() => void requestPreparation()}>
                          Check for a fresh mock
                        </Button>
                        <Button size="lg" variant="outline" onClick={() => router.push("/student/quizzes?mode=quick_test")}>
                          Try a short practice set
                        </Button>
                      </>
                    )}
                    {data?.examMeta && data.skipEligibility.eligible && (
                      <Button
                        variant="outline"
                        size="lg"
                        onClick={handleSkipExam}
                        disabled={actionBusy}
                      >
                        <SkipForward className="h-4 w-4" />
                        Skip ({data.skipEligibility.remainingSkips} left)
                      </Button>
                    )}
                  </div>
                )}

                {!data?.skipEligibility.eligible && data?.skipEligibility.reason && (
                  <p className="text-xs text-muted">{data.skipEligibility.reason}</p>
                )}
              </CardContent>
            </Card>

            <Card glass className="md:col-span-5">
              <CardHeader>
                <CardTitle>Printable A4 OMR Sheet</CardTitle>
                <CardDescription>
                  Print the single-page OMR sheet (Q001–Q180) before starting your timer. Check that it shows the same booklet code as your exam.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Button variant="outline" className="w-full" onClick={handleDownloadOMR}>
                  <Download className="h-4 w-4" />
                  Download / Print 1-Page OMR PDF
                </Button>
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => router.push(omrHref)}
                >
                  <Upload className="h-4 w-4" />
                  Go to OMR Upload
                </Button>
                <p className="text-[11px] text-muted leading-relaxed">
                  Includes 4 corner alignment markers, Roll No. & Booklet grids, and all 180 bubble rows on one A4 page.
                </p>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
