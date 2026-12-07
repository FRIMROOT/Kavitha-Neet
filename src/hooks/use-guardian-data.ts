"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import type { AIUsageStats, ExamAttemptRecord, SkipRecord } from "@/types/domain";

export interface GuardianOverviewPayload {
  dateKey: string;
  weekKey: string;
  student: {
    uid: string;
    displayName: string;
    targetScore: number;
    targetExamDate: string;
    totalXp: number;
    level: number;
  };
  performance: {
    latestScore: number | null;
    personalBest: number | null;
    averageScore: number | null;
    completedCount: number;
    skippedCount: number;
    missedCount: number;
    excusedCount: number;
  };
  attempts: ExamAttemptRecord[];
  skipRecord: SkipRecord;
  mastery: Array<{
    chapterId: string;
    chapterName: string;
    subject: string;
    masteryPercent: number;
    totalAttempted: number;
    totalCorrect: number;
  }>;
  dailyStats: Array<{
    dateKey: string;
    questionsAnswered?: number;
    correctAnswers?: number;
    studySecondsObserved?: number;
    xpEarned?: number;
    examScore?: number;
  }>;
  aiMonitor: {
    examAI: AIUsageStats;
    learningAI: AIUsageStats;
    queuedExamJobs?: number;
    queuedLearningJobs?: number;
    combinedBudgetDaily: number;
  };
  questionBank: {
    totalEligible: number;
    rejected: number;
    quarantined: number;
    bySubject: Record<string, number>;
    byTrainingLevel: Record<string, number>;
    coverage: { unitCount: number; topicCount: number; mappedTopics: number };
    numericalTemplates: number;
    previousYearQuestions: number;
    reserveExamsCount: number;
    todayPaperReady: boolean;
  };
  automationRuns: Array<{
    id: string;
    jobType: string;
    dateKey: string;
    status: string;
    startedAt: string;
    finishedAt?: string;
    error?: string;
  }>;
  systemAlerts: Array<{
    id: string;
    severity: string;
    category: string;
    message: string;
    resolved: boolean;
    createdAt: string;
  }>;
}

export function useGuardianData() {
  const router = useRouter();
  const { profile, loading: authLoading } = useAuth();
  const authFetch = useAuthFetch();
  const [data, setData] = useState<GuardianOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const res = await authFetch<GuardianOverviewPayload>("/api/guardian/overview");
      setData(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load guardian data.");
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    if (!authLoading && !profile) {
      router.replace("/login");
      return;
    }
    if (profile?.role === "student") {
      router.replace("/student/dashboard");
      return;
    }
    if (!profile) return;
    let active = true;
    authFetch<GuardianOverviewPayload>("/api/guardian/overview")
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load guardian data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, profile, router, authFetch]);

  return { data, loading, error, reload };
}
