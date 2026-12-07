"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Award, Lock, Trophy } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-primitives";
import { Progress } from "@/components/ui/progress";
import { ACHIEVEMENTS, calculateLevelProgress } from "@/lib/xp/xp-engine";

export default function AchievementsPage() {
  const router = useRouter();
  const { profile, loading: authLoading } = useAuth();
  const authFetch = useAuthFetch();
  const [unlockedIds, setUnlockedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!authLoading && !profile) router.replace("/login");
    if (profile) {
      void authFetch<{ unlockedAchievements: Array<{ achievementId?: string; id?: string }> }>(
        "/api/student/goals"
      )
        .then((res) => {
          setUnlockedIds(
            new Set(res.unlockedAchievements.map((u) => u.achievementId || u.id || ""))
          );
        })
        .catch(() => {});
    }
  }, [authLoading, profile, router, authFetch]);

  const lvl = calculateLevelProgress(profile?.totalXp || 0);

  return (
    <AppShell roleOverride="student">
      <div className="space-y-6">
        <PageHeader
          badge="Deterministic XP & Badges"
          title="XP, Levels & Achievements"
          description="Immutable XP ledger milestones unlocked strictly through completed exams, quizzes, streaks, and mastery."
        />

        <Card variant="aurora" className="p-6 sm:p-7 relative overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-wider opacity-85">Current Rank</p>
              <h2 className="font-heading text-2xl font-bold mt-1">
                Level {lvl.level} — {lvl.title}
              </h2>
              <p className="text-sm opacity-90 font-mono-tabular mt-1">
                {lvl.totalXp} Total XP • {lvl.xpRemainingForNextLevel} XP to Level {lvl.level + 1}
              </p>
            </div>
            <Trophy className="h-12 w-12 opacity-90" />
          </div>
          <div className="mt-4">
            <Progress value={lvl.progressPercent} className="bg-white/25" barClassName="bg-white" />
          </div>
        </Card>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {ACHIEVEMENTS.map((ach) => {
            const unlocked = unlockedIds.has(ach.id);
            return (
              <Card
                key={ach.id}
                className={`p-5 flex items-start gap-4 ${
                  unlocked ? "border-primary/50" : "opacity-70"
                }`}
              >
                <div
                  className={`h-11 w-11 rounded-[14px] flex items-center justify-center shrink-0 ${
                    unlocked ? "bg-primary text-white" : "bg-secondary text-muted"
                  }`}
                >
                  {unlocked ? <Award className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-heading font-semibold text-sm">{ach.name}</h3>
                    <Badge variant={unlocked ? "success" : "outline"} className="capitalize">
                      {ach.tier}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted">{ach.description}</p>
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
