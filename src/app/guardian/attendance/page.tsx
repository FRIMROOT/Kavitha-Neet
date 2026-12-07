"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { useGuardianData } from "@/hooks/use-guardian-data";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { BentoSkeleton, PageHeader } from "@/components/ui/page-primitives";

export default function GuardianAttendancePage() {
  const { data, loading, reload } = useGuardianData();
  const authFetch = useAuthFetch();
  const [excuseDate, setExcuseDate] = useState("");
  const [excuseReason, setExcuseReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [excuseError, setExcuseError] = useState<string | null>(null);

  const handleExcuse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !excuseDate || excuseReason.trim().length < 5) return;
    setSaving(true);
    setExcuseError(null);
    try {
      await authFetch("/api/guardian/overview", {
        method: "POST",
        body: JSON.stringify({
          studentId: data.student.uid,
          assignedDate: excuseDate,
          reason: excuseReason.trim(),
        }),
      });
      setExcuseReason("");
      await reload();
    } catch (err) {
      setExcuseError(err instanceof Error ? err.message : "Failed to save excused status.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell roleOverride="guardian">
      <div className="space-y-6">
        <PageHeader
          badge="Examination Attendance & Skip History"
          title="Attendance & Weekly Skips"
          description="Track daily 180-question attendance, Monday-to-Saturday weekly skip usage, and optional emergency exceptions."
        />

        {loading || !data ? (
          <BentoSkeleton rows={1} />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-8">
              <CardHeader>
                <CardTitle>Daily Examination Log</CardTitle>
                <CardDescription>
                  Week {data.weekKey}: {data.skipRecord.skipsUsed}/{data.skipRecord.weeklyAllowance} skips used
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {data.attempts.length === 0 ? (
                  <p className="text-sm text-muted">No examination records yet.</p>
                ) : (
                  data.attempts.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-[14px] border border-border p-3.5 flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <div>
                        <p className="font-mono-tabular font-semibold">{a.assignedDate}</p>
                        <p className="text-xs text-muted">
                          {a.excuseReason || (a.graceUsed ? "Grace period used" : "Standard window")}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            a.status === "completed"
                              ? "success"
                              : a.status === "missed"
                                ? "error"
                                : "secondary"
                          }
                        >
                          {a.status.replace(/_/g, " ")}
                        </Badge>
                        {a.status === "completed" && a.scoreBreakdown && (
                          <Link href={`/student/exams/${a.id}/results`}>
                            <Button size="sm" variant="outline">
                              {a.scoreBreakdown.totalScore}/720
                            </Button>
                          </Link>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-4 h-fit">
              <CardHeader>
                <CardTitle>Emergency Excused Status</CardTitle>
                <CardDescription>
                  Guardian-only exception for illness or emergencies without altering ordinary weekly skip rules.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleExcuse} className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted">Date (IST)</label>
                    <Input type="date" value={excuseDate} onChange={(e) => setExcuseDate(e.target.value)} required />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted">Reason</label>
                    <Input
                      placeholder="e.g., Fever / medical appointment"
                      value={excuseReason}
                      onChange={(e) => setExcuseReason(e.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" disabled={saving} className="w-full">
                    {saving ? "Recording..." : "Mark Exam Excused"}
                  </Button>
                  {excuseError && (
                    <p role="alert" className="text-xs text-error">
                      {excuseError}
                    </p>
                  )}
                </form>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
