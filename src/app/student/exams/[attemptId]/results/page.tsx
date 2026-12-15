"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  BookOpenText,
  CheckCircle2,
  Flag,
  Sparkles,
  Trophy,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { QuestionDetails, QuestionOptionContent } from "@/components/questions/question-details";
import { MathText } from "@/components/question-paper/math-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BentoSkeleton, EmptyState } from "@/components/ui/page-primitives";
import { getISTParts } from "@/lib/scheduling/ist-clock";
import type {
  ExamAttemptRecord,
  ExamPaperQuestion,
  WrongAnswerTeaching,
} from "@/types/domain";

interface ReviewItem {
  question: ExamPaperQuestion;
  selectedOptions: number[];
  status: string;
  marks: number;
  correctOption: 1 | 2 | 3 | 4;
  explanation: string;
  optionExplanations?: Record<"1" | "2" | "3" | "4", string>;
  ncertReference?: string;
  isCorrect: boolean;
  teaching: WrongAnswerTeaching | null;
  teachingCacheKey?: string;
}

interface ResultsPayload {
  attempt: ExamAttemptRecord;
  examMeta: { id: string; assignedDate: string; bookletCode: string; paperMode?: "fresh_benchmark" | "revision" | null };
  reviewItems: ReviewItem[];
}

export default function ExamResultsPage() {
  const params = useParams<{ attemptId: string }>();
  const router = useRouter();
  const { profile, loading: authLoading } = useAuth();
  const authFetch = useAuthFetch();

  const [data, setData] = useState<ResultsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<"all" | "correct" | "incorrect" | "unanswered">("all");
  const [filterSubject, setFilterSubject] = useState<string>("All");
  const [reviewPage, setReviewPage] = useState(0);
  const [reportedIds, setReportedIds] = useState<Set<string>>(new Set());
  const [resumingTeaching, setResumingTeaching] = useState(false);
  const [followUpState, setFollowUpState] = useState<
    Record<string, { selected: number; isCorrect: boolean; explanation: string; xpAwarded: number }>
  >({});
  const queuedAttempt = useRef<string | null>(null);

  useEffect(() => {
    if (!authLoading && !profile) {
      router.replace("/login");
      return;
    }
    if (!profile) return;
    let active = true;
    authFetch<ResultsPayload>(`/api/exams/${params.attemptId}/results`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Unable to load results.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, profile, router, authFetch, params.attemptId]);

  const reviewedAttempt = data?.attempt.id;
  const reviewedDate = data?.attempt.assignedDate;
  useEffect(() => {
    if (profile?.role !== "student" || !reviewedAttempt || reviewedDate !== getISTParts().dateKey || queuedAttempt.current === reviewedAttempt) return;
    queuedAttempt.current = reviewedAttempt;
    void authFetch("/api/exams/prepare", { method: "POST", body: JSON.stringify({ afterAttemptId: reviewedAttempt }) })
      .catch(() => undefined);
  }, [authFetch, profile?.role, reviewedAttempt, reviewedDate]);

  const filteredItems = useMemo(() => {
    if (!data) return [];
    return data.reviewItems.filter((item) => {
      if (filterSubject !== "All" && item.question.subject !== filterSubject) return false;
      if (filterStatus === "correct") return item.isCorrect;
      if (filterStatus === "incorrect") return item.status === "incorrect" || item.status === "multiple_marked";
      if (filterStatus === "unanswered") return item.status === "unanswered";
      return true;
    });
  }, [data, filterStatus, filterSubject]);
  const pageSize = 30;
  const firstItem = reviewPage * pageSize;
  const pageCount = Math.ceil(filteredItems.length / pageSize);
  const moveReviewPage = (page: number) => {
    setReviewPage(page);
    document.getElementById("question-review")?.scrollIntoView({ block: "start" });
  };

  const handleReportQuestion = async (questionId: string) => {
    const details = prompt("Describe the issue with this question (answer key, diagram, calculation):");
    if (!details || details.trim().length < 5) return;
    try {
      await authFetch("/api/student/reports", {
        method: "POST",
        body: JSON.stringify({
          questionId,
          attemptId: params.attemptId,
          reason: "wrong_answer_key",
          details: details.trim(),
        }),
      });
      setReportedIds((prev) => new Set(prev).add(questionId));
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to report question.");
    }
  };

  const handleResumeTeaching = async () => {
    try {
      setResumingTeaching(true);
      await authFetch(`/api/exams/${params.attemptId}/teaching`, { method: "POST" });
      const fresh = await authFetch<ResultsPayload>(`/api/exams/${params.attemptId}/results`);
      setData(fresh);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Unable to generate remaining teaching.");
    } finally {
      setResumingTeaching(false);
    }
  };

  const handleAnswerFollowUp = async (
    questionId: string,
    cacheKey: string | undefined,
    selectedOption: number
  ) => {
    if (!cacheKey) return;
    try {
      const res = await authFetch<{
        isCorrect: boolean;
        explanation: string;
        xpAwarded: number;
      }>(`/api/exams/${params.attemptId}/teaching`, {
        method: "PUT",
        body: JSON.stringify({ questionId, cacheKey, selectedOption }),
      });
      setFollowUpState((prev) => ({
        ...prev,
        [questionId]: { selected: selectedOption, ...res },
      }));
    } catch (err) {
      alert(err instanceof Error ? err.message : "Unable to verify answer.");
    }
  };

  const breakdown = data?.attempt.scoreBreakdown;

  return (
    <AppShell roleOverride={profile?.role}>
      <div className="space-y-6">
        {loading ? (
          <BentoSkeleton rows={2} />
        ) : error || !data || !breakdown ? (
          <EmptyState
            icon={<AlertTriangle className="h-6 w-6 text-warning" />}
            title="Results Unavailable"
            description={error || "Examination results are unavailable or not yet finalized."}
            action={<Button onClick={() => router.push("/student/exams")}>Back to Exams</Button>}
          />
        ) : (
          <>
            {/* Top Bento Score Hero */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <Card variant="aurora" className="lg:col-span-5 p-6 flex flex-col justify-between relative overflow-hidden">
                <div className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/10 blur-2xl" />
                <div className="space-y-2 relative z-10">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-0.5 text-xs font-medium">
                      {data.examMeta.assignedDate}
                    </span>
                    {data.examMeta.paperMode && <span className="rounded-full bg-white/15 px-3 py-0.5 text-xs font-medium">
                      {data.examMeta.paperMode === "revision" ? "Revision mock" : "Fresh benchmark"}
                    </span>}
                    {data.attempt.personalBest && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/25 border border-emerald-300/40 px-3 py-0.5 text-xs font-semibold">
                        <Trophy className="h-3.5 w-3.5" />
                        Personal Best!
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-2 pt-2">
                    <span className="font-mono-tabular text-5xl font-bold">
                      {breakdown.totalScore}
                    </span>
                    <span className="font-mono-tabular text-xl text-white/75">/ {breakdown.maxScore}</span>
                  </div>
                  <p className="text-sm text-white/85">
                    Percentage: {breakdown.percentage}% • Attempted Accuracy: {breakdown.accuracyAmongAttempted}%
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-5 mt-5 border-t border-white/20 text-center relative z-10">
                  <div className="rounded-[14px] bg-white/15 backdrop-blur-md p-2.5">
                    <p className="font-mono-tabular text-lg font-bold">{breakdown.correctCount}</p>
                    <p className="text-[11px] text-white/80">Correct (+4)</p>
                  </div>
                  <div className="rounded-[14px] bg-white/15 backdrop-blur-md p-2.5">
                    <p className="font-mono-tabular text-lg font-bold">{breakdown.incorrectCount}</p>
                    <p className="text-[11px] text-white/80">Incorrect (-1)</p>
                  </div>
                  <div className="rounded-[14px] bg-white/15 backdrop-blur-md p-2.5">
                    <p className="font-mono-tabular text-lg font-bold">{breakdown.unansweredCount}</p>
                    <p className="text-[11px] text-white/80">Unanswered</p>
                  </div>
                </div>
              </Card>

              <Card className="lg:col-span-7">
                <CardHeader>
                  <CardTitle>Subject-Wise Score Breakdown</CardTitle>
                  <CardDescription>
                    Marks lost to negative marking: {breakdown.marksLostToNegative} • XP Earned: +{data.attempt.xpAwarded ?? 0} • Grace Used: {data.attempt.graceUsed ? "Yes" : "No"}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={Object.values(breakdown.bySubject)}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                        <XAxis dataKey="subject" tick={{ fontSize: 12 }} />
                        <YAxis domain={[(min: number) => Math.min(0, min), 180]} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="marks" fill="#6C44D9" radius={[8, 8, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead><tr><th scope="col">Subject</th><th scope="col">Answered</th><th scope="col">Correct</th><th scope="col">Mistakes</th><th scope="col">Blank</th><th scope="col">Marks</th></tr></thead>
                      <tbody>{Object.values(breakdown.bySubject).map((subject) => (
                        <tr key={subject.subject} className="border-t border-border">
                          <th scope="row" className="py-2 pr-2">{subject.subject}</th><td>{subject.attempted}</td><td>{subject.correct}</td><td>{subject.incorrect}</td><td>{subject.unanswered}</td><td>{subject.marks} / {subject.maxMarks}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Question-Wise Review & Personalized Wrong-Answer Teaching */}
            <Card id="question-review" className="scroll-mt-20 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-heading text-xl font-bold">
                    Question-Wise Review & Personalized AI Teaching
                  </h2>
                  <p className="text-xs text-muted">
                    {filteredItems.length ? `Showing ${firstItem + 1}–${Math.min(firstItem + pageSize, filteredItems.length)} of ${filteredItems.length} matching questions` : "No matching questions"}
                  </p>
                  <Link href="/student/history?kind=exam" className="text-sm text-primary underline">Full NEET test history</Link>
                </div>
                <div className="flex flex-wrap gap-2">
                  {data.attempt.teachingStatus === "partial" && profile?.role === "student" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={handleResumeTeaching}
                      disabled={resumingTeaching}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {resumingTeaching ? "Generating Teaching..." : "Resume Remaining AI Teaching"}
                    </Button>
                  )}
                  {(["all", "incorrect", "unanswered", "correct"] as const).map((st) => (
                    <Button
                      key={st}
                      variant={filterStatus === st ? "default" : "outline"}
                      size="sm"
                      onClick={() => { setFilterStatus(st); setReviewPage(0); }}
                      className="capitalize"
                    >
                      {st}
                    </Button>
                  ))}
                  {(["All", "Physics", "Chemistry", "Botany", "Zoology"] as const).map((subj) => (
                    <Button
                      key={subj}
                      variant={filterSubject === subj ? "secondary" : "ghost"}
                      size="sm"
                      onClick={() => { setFilterSubject(subj); setReviewPage(0); }}
                    >
                      {subj}
                    </Button>
                  ))}
                </div>
              </div>
              {pageCount > 1 && (
                <div className="flex items-center justify-between gap-2">
                  <Button size="sm" variant="outline" disabled={reviewPage === 0} onClick={() => setReviewPage(reviewPage - 1)}>Previous</Button>
                  <label className="text-sm">Page <select className="rounded border border-border bg-card px-2 py-1" value={reviewPage} onChange={(e) => setReviewPage(Number(e.target.value))}>
                    {Array.from({ length: pageCount }, (_, i) => <option key={i} value={i}>{i + 1} of {pageCount}</option>)}
                  </select></label>
                  <Button size="sm" variant="outline" disabled={reviewPage >= pageCount - 1} onClick={() => setReviewPage(reviewPage + 1)}>Next</Button>
                </div>
              )}

              <div className="space-y-4">
                {filteredItems.slice(firstItem, firstItem + pageSize).map((item) => {
                  const selectedText = item.selectedOptions.length
                    ? item.selectedOptions.join(", ")
                    : "Unanswered";
                  return (
                    <div
                      key={item.question.id}
                      className="rounded-[20px] border border-border bg-card/70 p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular font-bold">
                            Q{item.question.questionNumber}
                          </span>
                          <Badge variant="outline">{item.question.subject}</Badge>
                          <Badge variant="outline">{item.question.chapterName}</Badge>
                          <Badge variant="secondary" className="capitalize">
                            {item.question.difficulty}
                          </Badge>
                        </div>

                        <div className="flex items-center gap-2">
                          {item.isCorrect ? (
                            <Badge variant="success">
                              <CheckCircle2 className="h-3.5 w-3.5" /> +{item.marks} Marks
                            </Badge>
                          ) : item.status !== "unanswered" ? (
                            <Badge variant="error">
                              <XCircle className="h-3.5 w-3.5" /> {item.marks} Mark (Marked {selectedText})
                            </Badge>
                          ) : (
                              <Badge variant="outline">{item.marks} Marks (Unanswered)</Badge>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={reportedIds.has(item.question.id)}
                            onClick={() => void handleReportQuestion(item.question.id)}
                          >
                            <Flag className="h-3.5 w-3.5" />
                            {reportedIds.has(item.question.id) ? "Reported" : "Report"}
                          </Button>
                        </div>
                      </div>

                      <div className="font-paper text-[15px] leading-relaxed">
                        <MathText text={item.question.stem} />
                      </div>
                      <QuestionDetails question={item.question} />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {item.question.options.map((opt) => {
                          const isCorrectOpt = opt.index === item.correctOption;
                          const isStudentOpt = item.selectedOptions.includes(opt.index);
                          return (
                            <div
                              key={opt.index}
                              className={`rounded-[12px] border p-2.5 text-sm flex items-start gap-2 ${
                                isCorrectOpt
                                  ? "border-success bg-success/10"
                                  : isStudentOpt
                                    ? "border-error bg-error/10"
                                    : "border-border"
                              }`}
                            >
                              <span className="font-mono-tabular font-bold">({opt.index})</span>
                              <QuestionOptionContent option={opt} />
                            </div>
                          );
                        })}
                      </div>

                      {/* Teaching / Explanation Box */}
                      <div className="rounded-[16px] bg-secondary/30 p-4 space-y-2 text-sm">
                        <p className="font-semibold flex items-center gap-1.5 text-primary">
                          <Sparkles className="h-4 w-4" />
                          {item.teaching ? "Personalized AI Teaching" : "Official Explanation"}
                        </p>
                        {item.teaching ? (
                          <div className="space-y-2 text-xs sm:text-sm">
                            <p className="text-muted">{item.teaching.whySelectedIncorrect}</p>
                            <p>
                              <MathText text={item.teaching.conceptExplanation} />
                            </p>
                            <ul className="list-disc pl-5 space-y-1">
                              {item.teaching.stepByStepSolution.map((step, i) => (
                                <li key={i}>
                                  <MathText text={step} />
                                </li>
                              ))}
                            </ul>
                            {item.teaching.ncertReference && (
                              <p className="text-xs text-muted">
                                Reference: {item.teaching.ncertReference}
                              </p>
                            )}
                            {item.teaching.followUpQuestion && profile?.role === "student" && (
                              <div className="mt-3 rounded-[14px] border border-primary/30 bg-card/80 p-3 space-y-2">
                                <p className="text-xs font-semibold text-primary">
                                  Verify Understanding (+10 XP)
                                </p>
                                <p className="text-xs">
                                  <MathText text={item.teaching.followUpQuestion.stem} />
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  {item.teaching.followUpQuestion.options.map((optText, idx) => {
                                    const optNum = idx + 1;
                                    const state = followUpState[item.question.id];
                                    const picked = state?.selected === optNum;
                                    return (
                                      <button
                                        key={idx}
                                        type="button"
                                        onClick={() =>
                                          void handleAnswerFollowUp(
                                            item.question.id,
                                            item.teachingCacheKey,
                                            optNum
                                          )
                                        }
                                        className={`text-left rounded-lg border px-2.5 py-1.5 text-xs ${
                                          picked
                                            ? state.isCorrect
                                              ? "border-success bg-success/15"
                                              : "border-error bg-error/15"
                                            : "border-border hover:bg-secondary/40"
                                        }`}
                                      >
                                        ({optNum}) <MathText text={optText} />
                                      </button>
                                    );
                                  })}
                                </div>
                                {followUpState[item.question.id] && (
                                  <p className="text-[11px] text-muted">
                                    {followUpState[item.question.id].isCorrect
                                      ? `Correct!${followUpState[item.question.id].xpAwarded ? ` +${followUpState[item.question.id].xpAwarded} XP awarded.` : ""}`
                                      : "Review the explanation above and try again."}
                                    {" "}
                                    <MathText text={followUpState[item.question.id].explanation} />
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs sm:text-sm">
                            <MathText text={item.explanation || ""} />
                          </p>
                        )}
                        <div className="pt-1">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              router.push(
                                `/student/teacher?topic=${encodeURIComponent(
                                  `${item.question.subject}: ${item.question.chapterName} - ${item.question.topic}`
                                )}`
                              )
                            }
                          >
                            <BookOpenText className="h-3.5 w-3.5" />
                            Discuss with AI Teacher
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {reviewPage + 1 < pageCount && <Button variant="outline" onClick={() => moveReviewPage(reviewPage + 1)}>Next questions</Button>}
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
