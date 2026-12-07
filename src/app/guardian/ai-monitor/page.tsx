"use client";

import React from "react";
import { Cpu } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useGuardianData } from "@/hooks/use-guardian-data";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BentoSkeleton, PageHeader } from "@/components/ui/page-primitives";
import { Progress } from "@/components/ui/progress";

export default function GuardianAIMonitorPage() {
  const { data, loading } = useGuardianData();

  const engines = data
    ? [
        {
          title: "Engine 1: Core Exam AI",
          desc: "180-Q exam generation, independent solver validation, OMR vision, exam teaching.",
          stats: data.aiMonitor.examAI,
          queued: data.aiMonitor.queuedExamJobs ?? 0,
        },
        {
          title: "Engine 2: Learning AI",
          desc: "Daily quizzes, practice tests, AI text/voice/image teacher, study planner.",
          stats: data.aiMonitor.learningAI,
          queued: data.aiMonitor.queuedLearningJobs ?? 0,
        },
      ]
    : [];

  return (
    <AppShell roleOverride="guardian">
      <div className="space-y-6">
        <PageHeader
          badge="Server-Side Dual Gemini Telemetry"
          title="AI System Monitor"
          description="Internal daily application request budgets, token consumption, and estimated cost (API secrets are never displayed)."
        />

        {loading || !data ? (
          <BentoSkeleton rows={1} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {engines.map(({ title, desc, stats, queued }) => {
              const remaining = Math.max(0, stats.dailyLimit - stats.requestsUsed);
              return (
                <Card key={stats.id} variant="glass" className="hover:-translate-y-0.5">
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <Cpu className="h-5 w-5 text-primary" />
                      <div className="flex items-center gap-2">
                        {queued > 0 && <Badge variant="outline">{queued} queued</Badge>}
                        <Badge variant={stats.failedRequests > 0 ? "warning" : "success"}>
                          {stats.failedRequests > 0 ? `${stats.failedRequests} failures` : "Operational"}
                        </Badge>
                      </div>
                    </div>
                    <CardTitle className="mt-2">{title}</CardTitle>
                    <CardDescription>{desc}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs font-medium">
                        <span>Internal Daily Budget Used</span>
                        <span className="font-mono-tabular">
                          {stats.requestsUsed} / {stats.dailyLimit} ({remaining} remaining)
                        </span>
                      </div>
                      <Progress value={stats.requestsUsed} max={stats.dailyLimit} />
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="rounded-[12px] bg-secondary/25 p-3">
                        <p className="text-muted">Input Tokens</p>
                        <p className="font-mono-tabular font-bold text-sm mt-0.5">
                          {stats.inputTokens.toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-[12px] bg-secondary/25 p-3">
                        <p className="text-muted">Answer Tokens</p>
                        <p className="font-mono-tabular font-bold text-sm mt-0.5">
                          {stats.outputTokens.toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-[12px] bg-secondary/25 p-3">
                        <p className="text-muted">Thinking Tokens</p>
                        <p className="font-mono-tabular font-bold text-sm mt-0.5">
                          {stats.thinkingTokens?.toLocaleString() ?? "—"}
                        </p>
                      </div>
                      <div className="rounded-[12px] bg-secondary/25 p-3">
                        <p className="text-muted">Estimated Cost Today</p>
                        <p className="font-mono-tabular font-bold text-sm mt-0.5">
                          ${stats.estimatedCostUsd.toFixed(4)}
                        </p>
                      </div>
                      <div className="rounded-[12px] bg-secondary/25 p-3">
                        <p className="text-muted">Last Success</p>
                        <p className="font-mono-tabular font-bold text-xs mt-0.5 truncate">
                          {stats.lastSuccessAt ? stats.lastSuccessAt.slice(11, 19) + " UTC" : "—"}
                        </p>
                      </div>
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
