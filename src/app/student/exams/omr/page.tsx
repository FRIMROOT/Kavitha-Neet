"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BentoSkeleton, EmptyState, PageHeader } from "@/components/ui/page-primitives";
import type { ExamAttemptRecord, OMRBubbleAnswer } from "@/types/domain";

interface TodayExamResponse {
  attempt: ExamAttemptRecord | null;
}

export default function OMRUploadPage() {
  return <Suspense fallback={<BentoSkeleton rows={1} />}><OMRUploadContent /></Suspense>;
}

function OMRUploadContent() {
  const router = useRouter();
  const attemptId = useSearchParams().get("attemptId");
  const attemptUrl = `/api/exams/today?view=omr${attemptId ? `&attemptId=${encodeURIComponent(attemptId)}` : ""}`;
  const { profile, loading: authLoading } = useAuth();
  const authFetch = useAuthFetch();

  const [attempt, setAttempt] = useState<ExamAttemptRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [files, setFiles] = useState<{ [page: number]: File | null }>({ 1: null, 2: null, 3: null });
  const [previews, setPreviews] = useState<{ [page: number]: string | null }>({ 1: null, 2: null, 3: null });
  const [multiPageMode, setMultiPageMode] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<OMRBubbleAnswer[]>([]);
  const [reviewAccepted, setReviewAccepted] = useState(false);

  const loadAttempt = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await authFetch<TodayExamResponse>(attemptUrl, { signal });
      if (signal?.aborted) return;
      setAttempt(res.attempt);
      if (res.attempt?.status === "completed") {
        router.replace(`/student/exams/${res.attempt.id}/results`);
        return;
      }
      if (res.attempt?.status === "review_required" && res.attempt.responses?.length) {
        setAnswers(res.attempt.responses);
      }
    } catch (err) {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : "Failed to load exam attempt.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [attemptUrl, authFetch, router]);

  useEffect(() => {
    if (!authLoading && !profile) {
      router.replace("/login");
      return;
    }
    if (!profile) return;
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) void loadAttempt(controller.signal); });
    return () => controller.abort();
  }, [authLoading, profile, router, loadAttempt]);

  const handleFileChange = (page: number, file: File | null) => {
    setFiles((prev) => ({ ...prev, [page]: file }));
    if (file) {
      const url = URL.createObjectURL(file);
      setPreviews((prev) => ({ ...prev, [page]: url }));
    } else {
      setPreviews((prev) => ({ ...prev, [page]: null }));
    }
  };

  const handleUploadAndRecognize = async () => {
    if (!attempt) return;
    if (!files[1] && !files[2] && !files[3]) {
      setError("Please select or capture at least one OMR sheet photo.");
      return;
    }

    setError(null);
    setUploading(true);
    setReviewAccepted(false);
    try {
      const form = new FormData();
      form.append("attemptId", attempt.id);
      if (files[1]) form.append("page1", files[1]);
      if (multiPageMode && files[2]) form.append("page2", files[2]);
      if (multiPageMode && files[3]) form.append("page3", files[3]);

      const res = await authFetch<{
        attemptId: string;
        status: string;
        reviewRequiredCount: number;
        answers: OMRBubbleAnswer[];
      }>("/api/exams/omr/upload", {
        method: "POST",
        body: form,
      });

      setAnswers(res.answers);
      await loadAttempt();
    } catch (err) {
      setError(err instanceof Error ? err.message : "OMR recognition failed.");
    } finally {
      setUploading(false);
    }
  };

  const toggleBubbleOption = (qNum: number, opt: number) => {
    setReviewAccepted(false);
    setAnswers((prev) =>
      prev.map((a) => {
        if (a.questionNumber !== qNum) return a;
        const already = a.selectedOptions.includes(opt);
        const nextOpts = already ? a.selectedOptions.filter((option) => option !== opt) : [...a.selectedOptions, opt];
        return {
          ...a,
          selectedOptions: nextOpts,
          status: nextOpts.length > 1 ? "multiple_marked" : nextOpts.length === 1 ? "answered" : "unanswered",
          manuallyReviewed: true,
          needsReview: false,
        };
      })
    );
  };

  const handleConfirmAndScore = async () => {
    if (!attempt?.omrUploadIds?.[0] || !reviewAccepted || flaggedRows.length || answers.length !== 180) return;
    setConfirming(true);
    setError(null);
    try {
      await authFetch("/api/exams/omr/confirm", {
        method: "POST",
        body: JSON.stringify({
          attemptId: attempt.id,
          reviewedUploadId: attempt.omrUploadIds[0],
          reviewAccepted,
          answers: answers.map((a) => ({
            questionNumber: a.questionNumber,
            selectedOptions: a.selectedOptions,
            status: a.status,
            manuallyReviewed: Boolean(a.manuallyReviewed),
          })),
        }),
      });
      window.dispatchEvent(new Event("weekly-mock-updated"));
      router.push(`/student/exams/${attempt.id}/results`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to score OMR responses.");
    } finally {
      setConfirming(false);
    }
  };

  const flaggedRows = answers.filter((a) => !a.manuallyReviewed && (a.needsReview || a.status === "multiple_marked"));
  const currentStep = answers.length === 180 ? 3 : uploading ? 2 : 1;

  return (
    <AppShell roleOverride="student">
      <div className="max-w-5xl mx-auto space-y-6">
        <PageHeader
          badge="Official NTA 1-Page OMR Scanner"
          title="Upload & Review OMR Sheet"
          description="Capture or upload a clear photo of your single-page A4 NTA OMR sheet (Q001–Q180). Our AI reads every shaded bubble without seeing any answer key."
        />

        {/* Step Indicator */}
        <Card variant="glass" className="p-4">
          <div className="grid grid-cols-3 gap-3 text-xs">
            {[
              { step: 1, label: "1. Capture / Upload 1-Page OMR" },
              { step: 2, label: "2. Automated Bubble Scan" },
              { step: 3, label: "3. Confirm & Score (720 Marks)" },
            ].map((s) => (
              <div
                key={s.step}
                className={`rounded-[14px] px-3 py-2 font-medium text-center transition-colors ${
                  currentStep >= s.step
                    ? "bg-primary text-white shadow-sm"
                    : "bg-secondary/35 text-muted"
                }`}
              >
                {s.label}
              </div>
            ))}
          </div>
        </Card>

        {error && (
          <div role="alert" className="rounded-[16px] border border-error/40 bg-error/10 p-4 text-sm text-error flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <BentoSkeleton rows={1} />
        ) : !attempt ? (
          <EmptyState
            icon={<Camera className="h-6 w-6" />}
            title="No Examination Awaiting OMR"
            description="Start and complete today's 180-question NEET booklet before uploading your printed OMR sheet."
            action={<Button onClick={() => router.push("/student/exams")}>Go to Daily Exam</Button>}
          />
        ) : answers.length === 180 ? (
          /* Recognition Review Screen */
          <Card glass>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-primary" />
                    Confirm Extracted OMR Bubbles
                  </CardTitle>
                  <CardDescription>
                    {flaggedRows.length > 0
                      ? `Check the ${flaggedRows.length} flagged rows against your paper.`
                      : "Compare the extracted bubbles with your paper before scoring."}
                  </CardDescription>
                </div>
                <Button size="lg" onClick={handleConfirmAndScore} disabled={confirming || flaggedRows.length > 0 || !reviewAccepted || !attempt?.omrUploadIds?.[0]}>
                  {confirming ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Scoring & Generating Teaching...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      Confirm & Calculate Score
                    </>
                  )}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              {flaggedRows.length > 0 && (
                <div className="space-y-3">
                  <h3 className="font-heading text-sm font-semibold text-warning">
                    Flagged Rows Requiring Confirmation ({flaggedRows.length})
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {flaggedRows.slice(0, 30).map((row) => (
                      <div
                        key={row.questionNumber}
                        className="rounded-[16px] border border-warning/40 bg-warning/5 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono-tabular font-bold text-sm">
                            Q{row.questionNumber}
                          </span>
                          <Badge variant="warning">
                            {row.status.replace("_", " ")} ({Math.round(row.confidence * 100)}%)
                          </Badge>
                        </div>
                        {row.cropUrl && (
                          <img
                            src={row.cropUrl}
                            alt={`OMR strip crop around Q${row.questionNumber}`}
                            className="w-full max-h-24 object-cover rounded-lg border border-border"
                          />
                        )}
                        <div className="flex items-center gap-2">
                          {[1, 2, 3, 4].map((opt) => {
                            const active = row.selectedOptions.includes(opt);
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => toggleBubbleOption(row.questionNumber, opt)}
                                className={`h-8 w-8 rounded-full font-mono-tabular text-xs font-bold border transition-colors ${
                                  active
                                    ? "bg-primary text-white border-primary"
                                    : "border-border bg-card hover:bg-secondary/50"
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                          <span className="text-[11px] text-muted ml-auto">
                            Tap to add or remove each marked bubble
                          </span>
                        </div>
                        <Button type="button" size="sm" variant="outline" onClick={() => {
                          setAnswers((previous) => previous.map((answer) => answer.questionNumber === row.questionNumber
                            ? { ...answer, manuallyReviewed: true } : answer));
                        }}>Keep this reading</Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h3 className="font-heading text-sm font-semibold mb-3">
                  All 180 Detected Responses
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-96 overflow-y-auto pr-1">
                  {answers.map((a) => (
                    <div
                      key={a.questionNumber}
                      className="rounded-[12px] border border-border bg-card/80 p-2 flex items-center justify-between text-xs"
                    >
                      <span className="font-mono-tabular font-semibold">Q{a.questionNumber}</span>
                      <div className="flex gap-1">
                        {[1, 2, 3, 4].map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => toggleBubbleOption(a.questionNumber, opt)}
                            className={`h-5 w-5 rounded-full text-[10px] font-mono-tabular border ${
                              a.selectedOptions.includes(opt)
                                ? "bg-primary text-white border-primary"
                                : "border-border text-muted"
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={reviewAccepted} onChange={(event) => setReviewAccepted(event.target.checked)}
                  disabled={flaggedRows.length > 0} />
                I checked the extracted answers against my marked sheet.
              </label>
            </CardContent>
          </Card>
        ) : (
          /* Official 1-Page (default) or Optional 3-Page Camera / File Upload */
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted">
                {multiPageMode
                  ? "Legacy 3-Page Mode: upload pages 1, 2, and 3 (60 questions each)."
                  : "Official 1-Page NTA Mode: upload 1 clear full-page photo covering Q001–Q180."}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMultiPageMode((v) => !v)}
              >
                {multiPageMode ? "Use 1-Page Official Sheet" : "Have an older 3-Page Sheet?"}
              </Button>
            </div>

            <div className={`grid gap-5 ${multiPageMode ? "grid-cols-1 md:grid-cols-3" : "grid-cols-1 max-w-xl mx-auto"}`}>
              {(multiPageMode
                ? [
                    { page: 1, title: "OMR Page 1 of 3", range: "Q1 – Q60" },
                    { page: 2, title: "OMR Page 2 of 3", range: "Q61 – Q120" },
                    { page: 3, title: "OMR Page 3 of 3", range: "Q121 – Q180" },
                  ]
                : [{ page: 1, title: "Official 1-Page A4 OMR Sheet", range: "All 180 Questions (Q001 – Q180)" }]
              ).map(({ page, title, range }) => (
                <Card glass key={page} className="overflow-hidden">
                  <CardHeader>
                    <CardTitle className="text-base">{title}</CardTitle>
                    <CardDescription>{range}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {previews[page] ? (
                      <div className="space-y-2">
                        <img
                          src={previews[page]!}
                          alt={`${title} preview`}
                          className="w-full h-72 object-contain bg-secondary/20 rounded-[14px] border border-border"
                        />
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full"
                          onClick={() => handleFileChange(page, null)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Retake / Replace
                        </Button>
                      </div>
                    ) : (
                      <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-[18px] border-2 border-dashed border-primary/35 bg-primary/5 p-4 text-center">
                        <div className="flex flex-wrap justify-center gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-primary/35 px-3 py-2 text-sm font-semibold hover:bg-primary/10 focus-within:outline-2 focus-within:outline-primary">
                            <Camera className="h-4 w-4 text-primary" />
                            Take photo
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              capture="environment"
                              className="sr-only"
                              onChange={(e) => handleFileChange(page, e.target.files?.[0] ?? null)}
                            />
                          </label>
                          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-primary/35 px-3 py-2 text-sm font-semibold hover:bg-primary/10 focus-within:outline-2 focus-within:outline-primary">
                            <Upload className="h-4 w-4 text-primary" />
                            Choose photo
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="sr-only"
                              onChange={(e) => handleFileChange(page, e.target.files?.[0] ?? null)}
                            />
                          </label>
                        </div>
                        <span className="text-xs text-muted">JPEG, PNG or WebP (max 12 MB)</span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="flex justify-end">
              <Button size="lg" onClick={handleUploadAndRecognize} disabled={uploading}>
                {uploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Scanning 180 OMR Bubbles...
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    Upload & Analyze OMR Sheet
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
