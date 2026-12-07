"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, BookOpenText, Loader2, Play } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { LoadingScreen } from "@/components/layout/loading-screen";
import { startPracticeSession } from "@/components/practice/practice-session-api";
import { PracticeTestRunner } from "@/components/practice/practice-test-runner";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { MathText } from "@/components/question-paper/math-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { NEET_SYLLABUS, SUBJECT_LIST } from "@/config/syllabus";
import { OFFICIAL_SYLLABUS, OFFICIAL_UNITS } from "@/config/syllabus-2026";
import type { ConceptMasteryLevel } from "@/lib/scoring/concept-mastery";
import type { SanitizedQuestion, SyllabusChapter } from "@/types/domain";

interface ChapterStatsItem {
  chapterId: string;
  masteryPercent: number;
  totalAttempted: number;
  totalCorrect: number;
}

function ChaptersContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { profile, loading: authLoading, getIdToken } = useAuth();
  const authFetch = useAuthFetch();
  const [selectedSubject, setSelectedSubject] = useState<string>(
    searchParams.get("subject") ?? "All"
  );
  const [selectedClass, setSelectedClass] = useState<string>("All");
  const [search, setSearch] = useState("");
  const [chapterStats, setChapterStats] = useState<Record<string, ChapterStatsItem>>({});
  const [conceptStats, setConceptStats] = useState<Record<string, ConceptMasteryLevel[]>>({});
  const [inventory, setInventory] = useState<{ chapterCounts: Record<string, number>; topicCounts: Record<string, number> } | null>(null);
  const [startingChapterId, setStartingChapterId] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<{
    quizId: string;
    chapter: SyllabusChapter;
    topic?: NonNullable<SyllabusChapter["officialTopics"]>[number];
    questions: SanitizedQuestion[];
    fallbackNotice?: string;
  } | null>(null);

  const loadChapterStats = useCallback(() => {
    return authFetch<{
      mastery: ChapterStatsItem[];
      chapterCounts: Record<string, number>;
      topicCounts: Record<string, number>;
      conceptMastery?: ConceptMasteryLevel[];
    }>("/api/student/chapters")
      .then((res) => {
        const map: Record<string, ChapterStatsItem> = {};
        for (const item of res.mastery || []) {
          map[item.chapterId] = item;
        }
        setChapterStats(map);
        setInventory({ chapterCounts: res.chapterCounts, topicCounts: res.topicCounts });
        const concepts: Record<string, ConceptMasteryLevel[]> = {};
        for (const stat of res.conceptMastery ?? []) (concepts[stat.topicId] ??= []).push(stat);
        setConceptStats(concepts);
      })
      .catch(() => {});
  }, [authFetch]);

  useEffect(() => {
    if (!authLoading && !profile) {
      router.replace("/login");
      return;
    }
    if (!profile) return;
    void loadChapterStats();
  }, [authLoading, profile, router, loadChapterStats]);

  const handleStartChapterTest = useCallback(
    async (ch: SyllabusChapter, topic?: NonNullable<SyllabusChapter["officialTopics"]>[number]) => {
      setStartingChapterId(ch.id);
      setTestError(null);
      try {
        const data = await startPracticeSession(getIdToken, {
          mode: "chapter_test",
          subject: ch.subject,
          chapterId: ch.id,
          ...(topic ? { topicId: topic.id } : {}),
          questionCount: 5,
          difficulty: "mixed",
          adaptive: true,
          freshGenerate: true,
        });
        setActiveSession({
          quizId: data.quizId,
          chapter: ch,
          topic,
          questions: data.questions,
          fallbackNotice: data.fallbackNotice,
        });
      } catch (err) {
        setTestError(
          err instanceof Error ? err.message : `Failed to prepare test for ${ch.name}.`
        );
      } finally {
        setStartingChapterId(null);
      }
    },
    [getIdToken]
  );

  const term = search.trim().toLowerCase();
  const filtered = NEET_SYLLABUS.filter((c) => {
    if (selectedSubject !== "All" && c.subject !== selectedSubject) return false;
    if (selectedClass !== "All" && String(c.classLevel) !== selectedClass) return false;
    return !term || [c.name, ...c.officialTopics.flatMap((topic) => [topic.name, ...topic.subtopics.map((item) => item.name)])]
      .some((label) => label.toLowerCase().includes(term));
  });

  return (
    <AppShell roleOverride="student">
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-heading text-3xl font-bold mt-2">Chapter-Wise Practice</h1>
            <p className="text-sm text-muted mt-1">
              Browse the <a className="underline" href={OFFICIAL_SYLLABUS.sourcePage}>NEET UG {OFFICIAL_SYLLABUS.examYear} syllabus</a> and see which topics have practice questions.
            </p>
          </div>
          {!activeSession && (
            <div className="flex flex-wrap gap-2">
              {(["All", ...SUBJECT_LIST] as const).map((s) => (
                <Button
                  key={s}
                  variant={selectedSubject === s ? "default" : "outline"}
                  size="sm"
                  onClick={() => setSelectedSubject(s)}
                >
                  {s}
                </Button>
              ))}
              {(["All", "11", "12"] as const).map((cl) => (
                <Button
                  key={cl}
                  variant={selectedClass === cl ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setSelectedClass(cl)}
                >
                  {cl === "All" ? "Class 11 & 12" : `Class ${cl}`}
                </Button>
              ))}
            </div>
          )}
        </div>

        {!activeSession && (
          <Input type="search" aria-label="Search syllabus" placeholder="Search chapters or topics" value={search} onChange={(event) => setSearch(event.target.value)} />
        )}

        {testError && (
          <div className="rounded-[18px] border border-error/40 bg-error/10 px-4 py-3 text-sm text-error flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{testError}</span>
          </div>
        )}

        {activeSession ? (
          <PracticeTestRunner
            quizId={activeSession.quizId}
            title={activeSession.topic?.name ?? `${activeSession.chapter.name} • Chapter Test`}
            questions={activeSession.questions}
            fallbackNotice={activeSession.fallbackNotice}
            secondsPerQuestion={null}
            onBack={() => setActiveSession(null)}
            onNewSet={() => void handleStartChapterTest(activeSession.chapter, activeSession.topic)}
            onSubmitted={() => void loadChapterStats()}
          />
        ) : filtered.length === 0 ? (
          <p className="text-sm text-muted" role="status">No chapters match these filters.</p>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((ch) => {
            const st = chapterStats[ch.id];
            const accuracy =
              st && st.totalAttempted > 0
                ? Math.round((st.totalCorrect / st.totalAttempted) * 1000) / 10
                : 0;

            return (
              <Card key={ch.id} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline">
                      {ch.subject} • Class {ch.classLevel}
                    </Badge>
                    {inventory && <span className="text-xs text-muted">{inventory.chapterCounts[ch.id] ?? 0} practice questions</span>}
                  </div>
                  <CardTitle className="mt-2">{ch.name}</CardTitle>
                  <CardDescription>
                    {ch.officialUnitIds.map((id) => OFFICIAL_UNITS.find((unit) => unit.id === id)?.name).join(" · ")}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <details className="rounded-xl border border-border p-3 text-sm">
                    <summary className="cursor-pointer font-semibold">{ch.officialTopics.length} syllabus topics</summary>
                    <ul className="mt-2 space-y-3">
                      {ch.officialTopics.map((topic) => (
                        <li key={topic.id}>
                          <p className="font-medium">{topic.name}</p>
                          <p className="text-xs text-muted">{topic.subtopics.map((item) => item.name).join(" · ")}</p>
                          {inventory && <p className="mt-1 text-xs text-muted">{inventory.topicCounts[topic.id] ?? 0} mapped questions</p>}
                          {conceptStats[topic.id]?.length > 0 && (
                            <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted" aria-label="Accuracy on distinct questions by level">
                              {[...conceptStats[topic.id]].sort((a, b) => a.level - b.level).map((stat) => (
                                <li key={stat.level}>L{stat.level} {stat.correct}/{stat.attempted} correct</li>
                              ))}
                            </ul>
                          )}
                          <Button size="sm" variant="ghost" className="mt-1" disabled={startingChapterId !== null} onClick={() => void handleStartChapterTest(ch, topic)}>
                            Practice {topic.name}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </details>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-muted">
                        {st ? `${st.totalAttempted} Qs • ${accuracy}% accuracy` : "Not attempted yet"}
                      </span>
                      <span className="font-mono-tabular font-semibold">
                        {st ? `${st.masteryPercent}% mastery` : "0%"}
                      </span>
                    </div>
                    <Progress value={st?.masteryPercent ?? 0} />
                  </div>

                  {ch.keyFormulas && ch.keyFormulas.length > 0 && (
                    <div className="rounded-[14px] bg-secondary/25 p-3 space-y-1 text-xs">
                      <p className="font-semibold text-muted">Key Formulas:</p>
                      <div className="flex flex-wrap gap-3">
                        {ch.keyFormulas.map((f, i) => (
                          <MathText key={i} text={f} />
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      className="flex-1"
                      disabled={startingChapterId !== null}
                      onClick={() => void handleStartChapterTest(ch)}
                    >
                      {startingChapterId === ch.id ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Creating Test...
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          Start Chapter Test
                        </>
                      )}
                    </Button>
                    <Link href={`/student/teacher?topic=${encodeURIComponent(`${ch.subject}: ${ch.name}`)}`}>
                      <Button variant="outline" size="sm">
                        <BookOpenText className="h-3.5 w-3.5" />
                        Ask AI Teacher
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
        )}
      </div>
    </AppShell>
  );
}

export default function ChaptersPage() {
  return (
    <Suspense fallback={<LoadingScreen label="Loading syllabus chapters…" />}>
      <ChaptersContent />
    </Suspense>
  );
}
