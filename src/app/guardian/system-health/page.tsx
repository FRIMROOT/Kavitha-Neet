"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { useGuardianData } from "@/hooks/use-guardian-data";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BentoSkeleton, PageHeader } from "@/components/ui/page-primitives";

interface ReportItem {
  id: string;
  questionId: string;
  reason: string;
  details: string;
  status: string;
  createdAt: string;
}

interface AdjustmentItem {
  id: string;
  examId: string;
  questionId: string;
  policy: string;
  previousScore: number;
  newScore: number;
  delta: number;
  createdAt: string;
}

export default function GuardianSystemHealthPage() {
  const { data, loading, reload } = useGuardianData();
  const authFetch = useAuthFetch();
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [adjustments, setAdjustments] = useState<AdjustmentItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    let active = true;
    authFetch<{ reports: ReportItem[]; scoreAdjustments: AdjustmentItem[] }>("/api/guardian/reports")
      .then((res) => {
        if (!active) return;
        setReports(res.reports || []);
        setAdjustments(res.scoreAdjustments || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [data, authFetch]);

  const handleResolveReport = async (
    rep: ReportItem,
    action: "retire_grant_bonus_all" | "dismiss_valid"
  ) => {
    try {
      setBusyId(rep.id);
      setActionError(null);
      await authFetch("/api/guardian/reports", {
        method: "POST",
        body: JSON.stringify({
          reportId: rep.id,
          questionId: rep.questionId,
          action,
          notes:
            action === "retire_grant_bonus_all"
              ? "Question retired; +4 bonus applied per adjustment policy."
              : "Verified valid and restored to auto_accepted pool.",
        }),
      });
      const fresh = await authFetch<{ reports: ReportItem[]; scoreAdjustments: AdjustmentItem[] }>(
        "/api/guardian/reports"
      );
      setReports(fresh.reports || []);
      setAdjustments(fresh.scoreAdjustments || []);
      await reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to resolve reported question.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell roleOverride="guardian">
      <div className="space-y-6">
        <PageHeader
          badge="Asia/Kolkata Scheduled Automation"
          title="System Health & Logs"
          description="Scheduled maintenance runs, system alerts, quarantined question reviews, and score adjustment history."
        />

        {loading || !data ? (
          <BentoSkeleton rows={1} />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Card>
                <CardHeader>
                  <CardTitle>Recent Scheduled Automation Runs</CardTitle>
                  <CardDescription>Idempotent Cloud Scheduler executions</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {data.automationRuns.length === 0 ? (
                    <p className="text-sm text-muted">No automation runs recorded yet.</p>
                  ) : (
                    data.automationRuns.map((run) => (
                      <div
                        key={run.id}
                        className="rounded-[14px] border border-border p-3 flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-semibold">{run.jobType}</p>
                          <p className="text-muted font-mono-tabular">
                            {run.dateKey} • {run.startedAt.slice(11, 19)} UTC
                          </p>
                          {run.error && <p className="text-error mt-1">{run.error}</p>}
                        </div>
                        <Badge
                          variant={
                            run.status === "completed"
                              ? "success"
                              : run.status === "failed"
                                ? "error"
                                : "warning"
                          }
                        >
                          {run.status}
                        </Badge>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>System Alerts & Quarantines</CardTitle>
                  <CardDescription>Exceptional issues requiring attention</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {data.systemAlerts.length === 0 ? (
                    <p className="text-sm text-muted">No active system alerts.</p>
                  ) : (
                    data.systemAlerts.map((al) => (
                      <div
                        key={al.id}
                        className="rounded-[14px] border border-border p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <Badge variant={al.severity === "error" ? "error" : "warning"}>
                            {al.category}
                          </Badge>
                          <span className="text-muted font-mono-tabular">{al.createdAt.slice(0, 10)}</span>
                        </div>
                        <p>{al.message}</p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Reported Questions & Score Adjustment Audit</CardTitle>
                <CardDescription>
                  Student-reported items are automatically quarantined; retire defective items or restore valid ones.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {actionError && (
                  <p role="alert" className="text-xs text-error">
                    {actionError}
                  </p>
                )}
                {reports.length === 0 ? (
                  <p className="text-sm text-muted">No faulty question reports logged.</p>
                ) : (
                  reports.map((rep) => (
                    <div
                      key={rep.id}
                      className="rounded-[14px] border border-border p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular font-semibold">{rep.questionId}</span>
                          <Badge variant="outline">{rep.reason}</Badge>
                          <Badge variant={rep.status === "quarantined_for_verification" ? "warning" : "success"}>
                            {rep.status}
                          </Badge>
                        </div>
                        <p className="text-muted">{rep.details}</p>
                      </div>
                      {rep.status === "quarantined_for_verification" && (
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === rep.id}
                            onClick={() => void handleResolveReport(rep, "dismiss_valid")}
                          >
                            Restore Valid
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={busyId === rep.id}
                            onClick={() => void handleResolveReport(rep, "retire_grant_bonus_all")}
                          >
                            Retire & Grant Bonus
                          </Button>
                        </div>
                      )}
                    </div>
                  ))
                )}

                {adjustments.length > 0 && (
                  <div className="pt-3 border-t border-border space-y-2">
                    <p className="text-xs font-semibold">Recent Score Adjustments</p>
                    {adjustments.map((adj) => (
                      <div key={adj.id} className="text-xs text-muted flex justify-between">
                        <span>
                          {adj.examId} • {adj.questionId} ({adj.policy})
                        </span>
                        <span className="font-mono-tabular font-semibold">
                          {adj.previousScore} → {adj.newScore} ({adj.delta >= 0 ? `+${adj.delta}` : adj.delta})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
