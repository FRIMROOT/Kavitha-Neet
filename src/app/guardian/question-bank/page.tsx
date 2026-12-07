"use client";

import React from "react";
import { Database } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useGuardianData } from "@/hooks/use-guardian-data";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BentoSkeleton, PageHeader } from "@/components/ui/page-primitives";

export default function GuardianQuestionBankPage() {
  const { data, loading } = useGuardianData();

  return (
    <AppShell roleOverride="guardian">
      <div className="space-y-6">
        <PageHeader
          title="Question Bank Monitor"
          description="Review eligible questions, difficulty estimates and syllabus coverage."
        />

        {loading || !data ? (
          <BentoSkeleton rows={1} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5">
              <Database className="h-5 w-5 text-primary mb-2" />
              <p className="text-xs text-muted">Eligible Auto-Accepted</p>
              <p className="font-mono-tabular text-3xl font-bold mt-1">{data.questionBank.totalEligible}</p>
            </Card>
            <Card className="p-5">
              <p className="text-xs text-muted">Reserve Exam Papers</p>
              <p className="font-mono-tabular text-3xl font-bold mt-1">{data.questionBank.reserveExamsCount}</p>
              <p className="text-xs text-muted mt-1">Target: 7 reserve papers</p>
            </Card>
            <Card className="p-5">
              <p className="text-xs text-muted">Rejected by Validator</p>
              <p className="font-mono-tabular text-3xl font-bold mt-1">{data.questionBank.rejected}</p>
            </Card>
            <Card className="p-5">
              <p className="text-xs text-muted">Quarantined (Reported)</p>
              <p className="font-mono-tabular text-3xl font-bold text-warning mt-1">
                {data.questionBank.quarantined}
              </p>
            </Card>

            <Card className="sm:col-span-2 lg:col-span-4">
              <CardHeader>
                <CardTitle>Subject Inventory Breakdown</CardTitle>
                <CardDescription>Minimum 45 per subject required per daily 180-question paper</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {Object.entries(data.questionBank.bySubject).map(([subj, count]) => (
                  <div key={subj} className="rounded-[16px] bg-secondary/25 p-4">
                    <p className="text-xs text-muted">{subj}</p>
                    <p className="font-mono-tabular text-2xl font-bold mt-1">{count}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="sm:col-span-2 lg:col-span-4">
              <CardHeader>
                <CardTitle>Syllabus coverage</CardTitle>
                <CardDescription>
                  {data.questionBank.coverage.mappedTopics} of {data.questionBank.coverage.topicCount} topics have mapped questions across {data.questionBank.coverage.unitCount} official units.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-sm">
                {Object.entries(data.questionBank.byTrainingLevel).map(([level, count]) => (
                  <p key={level} className="rounded-xl bg-secondary/25 p-3">L{level} · {count}</p>
                ))}
                <p className="sm:col-span-5 text-muted">{data.questionBank.numericalTemplates} numerical template questions · {data.questionBank.previousYearQuestions} previous-year questions</p>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
