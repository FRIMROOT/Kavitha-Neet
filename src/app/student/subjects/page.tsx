"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Atom, Dna, FlaskConical, Leaf, Loader2, Play } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { startPracticeSession } from "@/components/practice/practice-session-api";
import { PracticeTestRunner } from "@/components/practice/practice-test-runner";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-primitives";
import { Progress } from "@/components/ui/progress";
import { getChaptersBySubject, SUBJECT_LIST } from "@/config/syllabus";
import type { SanitizedQuestion, SubjectName } from "@/types/domain";

const SUBJECT_ICONS = {
  Physics: Atom,
  Chemistry: FlaskConical,
  Botany: Leaf,
  Zoology: Dna,
};

export default function SubjectsPage() {
  const router = useRouter();
  const { profile, loading: authLoading, getIdToken } = useAuth();
  const authFetch = useAuthFetch();
  const [mastery, setMastery] = useState<
    Record<string, { attempted: number; correct: number; masteryPercent: number }>
  >({});
  const [startingSubject, setStartingSubject] = useState<SubjectName | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<{
    quizId: string;
    subject: SubjectName;
    questions: SanitizedQuestion[];
    fallbackNotice?: string;
  } | null>(null);

  const loadMastery = useCallback(() => {
    void authFetch<{ subjectMastery: typeof mastery }>("/api/student/dashboard")
      .then((d) => setMastery(d.subjectMastery || {}))
      .catch(() => {});
  }, [authFetch]);

  useEffect(() => {
    if (!authLoading && !profile) router.replace("/login");
    if (profile) {
      loadMastery();
    }
  }, [authLoading, profile, router, loadMastery]);

  const handleStartSubjectTest = useCallback(
    async (subject: SubjectName) => {
      setStartingSubject(subject);
      setTestError(null);
      try {
        const data = await startPracticeSession(getIdToken, {
          mode: "subject_test",
          subject,
          questionCount: 10,
          difficulty: "mixed",
          freshGenerate: true,
        });
        setActiveSession({
          quizId: data.quizId,
          subject,
          questions: data.questions,
          fallbackNotice: data.fallbackNotice,
        });
      } catch (err) {
        setTestError(err instanceof Error ? err.message : `Failed to prepare ${subject} test.`);
      } finally {
        setStartingSubject(null);
      }
    },
    [getIdToken]
  );

  return (
    <AppShell roleOverride="student">
      <div className="space-y-6">
        <PageHeader
          badge="Subject Mastery"
          title="Subjects"
          description="Explore Physics, Chemistry, Botany, and Zoology with live chapter mastery and timed 10-question subject tests."
        />

        {testError && (
          <div className="rounded-[18px] border border-error/40 bg-error/10 px-4 py-3 text-sm text-error flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{testError}</span>
          </div>
        )}

        {activeSession ? (
          <PracticeTestRunner
            quizId={activeSession.quizId}
            title={`${activeSession.subject} Subject Test`}
            questions={activeSession.questions}
            fallbackNotice={activeSession.fallbackNotice}
            secondsPerQuestion={60}
            onBack={() => setActiveSession(null)}
            onNewSet={() => void handleStartSubjectTest(activeSession.subject)}
            onSubmitted={() => loadMastery()}
          />
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {SUBJECT_LIST.map((subject) => {
            const Icon = SUBJECT_ICONS[subject];
            const stat = mastery[subject] ?? { attempted: 0, correct: 0, masteryPercent: 0 };
            const chapters = getChaptersBySubject(subject);
            return (
              <Card key={subject} className="flex flex-col justify-between hover:-translate-y-0.5">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="h-11 w-11 rounded-[14px] bg-primary/12 text-primary flex items-center justify-center">
                      <Icon className="h-5 w-5" />
                    </div>
                    <Badge variant="secondary">{chapters.length} Chapters</Badge>
                  </div>
                  <CardTitle className="mt-3 text-xl">{subject}</CardTitle>
                  <CardDescription>
                    {stat.attempted} questions attempted • {stat.correct} correct
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-medium">
                      <span>Overall Mastery</span>
                      <span className="font-mono-tabular">{stat.masteryPercent}%</span>
                    </div>
                    <Progress value={stat.masteryPercent} />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      className="flex-1"
                      disabled={startingSubject !== null}
                      onClick={() => void handleStartSubjectTest(subject)}
                    >
                      {startingSubject === subject ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Creating {subject} Test...
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4" />
                          Start {subject} Test
                        </>
                      )}
                    </Button>
                    <Link href={`/student/chapters?subject=${subject}`}>
                      <Button variant="outline">Browse Chapters</Button>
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
