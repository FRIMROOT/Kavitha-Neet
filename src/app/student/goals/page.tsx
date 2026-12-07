"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Target } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import type { GoalRecord } from "@/types/domain";

export default function GoalsPage() {
  const router = useRouter();
  const { profile, loading: authLoading } = useAuth();
  const authFetch = useAuthFetch();

  const [goals, setGoals] = useState<GoalRecord[]>([]);
  const [title, setTitle] = useState("");
  const [metric, setMetric] = useState<GoalRecord["metric"]>("daily_questions");
  const [targetValue, setTargetValue] = useState(120);
  const [period, setPeriod] = useState<GoalRecord["period"]>("daily");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadGoals = useCallback(async () => {
    const res = await authFetch<{ goals: GoalRecord[] }>("/api/student/goals");
    setGoals(res.goals || []);
  }, [authFetch]);

  useEffect(() => {
    if (!authLoading && !profile) {
      router.replace("/login");
      return;
    }
    if (!profile) return;
    let active = true;
    authFetch<{ goals: GoalRecord[] }>("/api/student/goals")
      .then((res) => {
        if (active) setGoals(res.goals || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authLoading, profile, router, authFetch]);

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const unitMap: Record<GoalRecord["metric"], string> = {
      target_score: "marks",
      daily_questions: "questions",
      daily_study_minutes: "minutes",
      weekly_revisions: "revisions",
      accuracy_percent: "%",
      exam_completion: "exams",
    };
    setError(null);
    setSaving(true);
    try {
      await authFetch("/api/student/goals", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          metric,
          targetValue,
          unit: unitMap[metric],
          period,
        }),
      });
      setTitle("");
      await loadGoals();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save study goal.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell roleOverride="student">
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <Badge variant="default">Goal Tracking</Badge>
          <h1 className="font-heading text-3xl font-bold mt-2">Study Goals</h1>
          <p className="text-sm text-muted mt-1">
            Configure daily question, accuracy, revision, and target NEET score milestones.
          </p>
        </div>

        <Card glass>
          <CardHeader>
            <CardTitle>Create New Goal</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAddGoal} className="grid grid-cols-1 sm:grid-cols-6 gap-3">
              <Input
                placeholder="e.g., Solve 150 MCQs/day"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="sm:col-span-2"
              />
              <select
                value={metric}
                onChange={(e) => setMetric(e.target.value as GoalRecord["metric"])}
                className="h-10 rounded-[12px] border border-border bg-card px-3 text-sm"
                aria-label="Goal metric"
              >
                <option value="daily_questions">Daily Questions</option>
                <option value="target_score">Target NEET Score</option>
                <option value="daily_study_minutes">Daily Study Mins</option>
                <option value="weekly_revisions">Weekly Revisions</option>
                <option value="accuracy_percent">Accuracy %</option>
                <option value="exam_completion">Exams Completed</option>
              </select>
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value as GoalRecord["period"])}
                className="h-10 rounded-[12px] border border-border bg-card px-3 text-sm"
                aria-label="Goal period"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="overall">Overall</option>
              </select>
              <Input
                type="number"
                value={targetValue}
                onChange={(e) => setTargetValue(Number(e.target.value))}
                aria-label="Target value"
              />
              <Button type="submit" disabled={saving}>
                <Plus className="h-4 w-4" />
                {saving ? "Adding..." : "Add"}
              </Button>
            </form>
            {error && (
              <p role="alert" className="text-xs text-error mt-2">
                {error}
              </p>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((g) => (
            <Card key={g.id}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Badge variant="secondary" className="capitalize">
                    {g.period}
                  </Badge>
                  <Target className="h-4 w-4 text-primary" />
                </div>
                <CardTitle className="mt-2">{g.title}</CardTitle>
                <CardDescription className="font-mono-tabular">
                  {g.currentValue} / {g.targetValue} {g.unit}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Progress value={g.currentValue} max={g.targetValue} />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
