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
import type { ExamAttemptRecord, OMRBubbleAnswer, OMRSheetLayout } from "@/types/domain";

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
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [layout, setLayout] = useState<Exclude<OMRSheetLayout, "legacy">>("single");
  const [showScanner, setShowScanner] = useState(false);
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
      setLayout(res.attempt?.omrSheetLayout === "red-ab" ? "red-ab" : "single");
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

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.url);
  }, [photo]);

  const handleFileChange = (file: File | null) => {
    setError(null);
    setPhoto(file ? { file, url: URL.createObjectURL(file) } : null);
  };

  const openScanner = () => {
    handleFileChange(null);
    setShowScanner(true);
  };

  const handleUploadAndRecognize = async (entryMode: "scan" | "manual") => {
    if (!attempt || !photo || uploading) return;

    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("attemptId", attempt.id);
      form.append("entryMode", entryMode);
      form.append("layout", layout);
      form.append("page1", photo.file);

      const res = await authFetch<{
        uploadIds: string[];
        answers: OMRBubbleAnswer[];
      }>("/api/exams/omr/upload", {
        method: "POST",
        body: form,
      });

      setAnswers(res.answers);
      setAttempt({
        ...attempt,
        status: "review_required",
        omrEntryMode: entryMode,
        omrSheetLayout: layout,
        omrUploadIds: res.uploadIds,
        responses: res.answers,
      });
      setReviewAccepted(false);
      setShowScanner(false);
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
            manuallyReviewed: manualEntry || Boolean(a.manuallyReviewed),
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

  const manualEntry = attempt?.omrEntryMode === "manual";
  const redReview = attempt?.omrSheetLayout === "red-ab";
  const optionLabel = (option: number) => redReview ? "ABCD"[option - 1] : String(option);
  const flaggedRows = manualEntry ? [] : answers.filter((a) => !a.manuallyReviewed && (a.needsReview || a.status === "multiple_marked"));
  const hasReview = answers.length === 180;
  const reviewing = hasReview && !showScanner;
  const currentStep = reviewing ? 3 : uploading ? 2 : 1;

  return (
    <AppShell roleOverride="student">
      <div className="max-w-5xl mx-auto space-y-6">
        <PageHeader
          title="Scan OMR Sheet"
          description="Use one full-page photo, then check the detected answers before scoring."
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
        ) : reviewing ? (
          /* Recognition Review Screen */
          <Card glass>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-primary" />
                    {manualEntry ? "Enter answers from your sheet" : "Confirm Extracted OMR Bubbles"}
                  </CardTitle>
                  <CardDescription>
                    {manualEntry
                      ? "Select each marked option from this booklet and leave skipped questions blank."
                      : flaggedRows.length > 0
                      ? `Check the ${flaggedRows.length} flagged rows against your paper.`
                      : "Compare the extracted bubbles with your paper before scoring."}
                  </CardDescription>
                </div>
                <Button type="button" variant={manualEntry ? "default" : "outline"} onClick={openScanner} disabled={confirming}>
                  <Camera className="h-4 w-4" />
                  {manualEntry ? "Scan an OMR sheet" : "Scan a new photo"}
                </Button>
                <Button size="lg" onClick={handleConfirmAndScore} disabled={confirming || flaggedRows.length > 0 || !reviewAccepted || !attempt?.omrUploadIds?.[0]}>
                  {confirming ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Calculating score…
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
                                {optionLabel(opt)}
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
                  {manualEntry ? "All 180 questions" : "All 180 Detected Responses"}
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-96 overflow-y-auto pr-1">
                  {answers.map((a) => (
                    <div
                      key={a.questionNumber}
                      className="rounded-[12px] border border-border bg-card/80 p-2 flex flex-wrap items-center justify-between gap-1 text-xs"
                    >
                      <span className="font-mono-tabular font-semibold">Q{a.questionNumber}</span>
                      <div className="flex gap-1">
                        {[1, 2, 3, 4].map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            aria-label={`Question ${a.questionNumber}, option ${optionLabel(opt)}`}
                            aria-pressed={a.selectedOptions.includes(opt)}
                            onClick={() => toggleBubbleOption(a.questionNumber, opt)}
                            className={`h-7 w-7 rounded-full text-xs font-mono-tabular border ${
                              a.selectedOptions.includes(opt)
                                ? "bg-primary text-white border-primary"
                                : "border-border text-muted"
                            }`}
                          >
                            {optionLabel(opt)}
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
                I checked the answers and blanks for Q1–Q180 against the marked sheet for this booklet.
              </label>
            </CardContent>
          </Card>
        ) : (
          <Card glass className="mx-auto max-w-xl overflow-hidden">
            <CardHeader>
              <CardTitle className="text-base">One-page OMR upload</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="omr-sheet-layout" className="text-sm font-medium">Sheet layout</label>
                <select
                  id="omr-sheet-layout"
                  value={layout}
                  disabled={uploading}
                  onChange={(event) => {
                    setError(null);
                    setLayout(event.target.value === "red-ab" ? "red-ab" : "single");
                  }}
                  className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="single">Kavitha Q001–Q180</option>
                  <option value="red-ab">Red 200-question sheet (Sections A/B)</option>
                </select>
                <p className="text-sm text-muted">
                  {layout === "red-ab"
                    ? "Include both sections and all four columns. The mock uses Q1–Q180."
                    : "Include the full answer grid and all four black corner squares."}
                </p>
              </div>
              {photo ? (
                <div className="space-y-2">
                  <img
                    src={photo.url}
                    alt="Selected OMR sheet preview"
                    className="w-full h-72 object-contain bg-secondary/20 rounded-[14px] border border-border"
                  />
                  <Button type="button" variant="outline" size="sm" className="w-full" disabled={uploading} onClick={() => handleFileChange(null)}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Retake or replace photo
                  </Button>
                </div>
              ) : (
                <div className="flex min-h-52 flex-col items-center justify-center gap-3 rounded-[18px] border-2 border-dashed border-primary/35 bg-primary/5 p-4 text-center">
                  <div className="flex flex-wrap justify-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-primary/35 px-3 py-2 text-sm font-semibold hover:bg-primary/10 focus-within:outline-2 focus-within:outline-primary">
                      <Camera className="h-4 w-4 text-primary" />
                      Take photo
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        className="sr-only"
                        onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
                      />
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-primary/35 px-3 py-2 text-sm font-semibold hover:bg-primary/10 focus-within:outline-2 focus-within:outline-primary">
                      <Upload className="h-4 w-4 text-primary" />
                      Choose photo
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(event) => handleFileChange(event.target.files?.[0] ?? null)}
                      />
                    </label>
                  </div>
                  <span className="text-xs text-muted">JPEG, PNG or WebP (max 12 MB)</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" onClick={() => void handleUploadAndRecognize("scan")} disabled={!photo || uploading}>
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  {uploading ? "Processing sheet…" : "Scan OMR sheet"}
                </Button>
                {hasReview && (
                  <Button type="button" variant="outline" disabled={uploading} onClick={() => {
                    handleFileChange(null);
                    setShowScanner(false);
                  }}>
                    Back to review
                  </Button>
                )}
                {photo && !hasReview && (
                  <Button type="button" variant="ghost" onClick={() => void handleUploadAndRecognize("manual")} disabled={uploading}>
                    Enter answers manually
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
