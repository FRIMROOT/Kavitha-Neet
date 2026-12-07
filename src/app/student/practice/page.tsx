"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, FileText, RefreshCw, Target, Zap } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-primitives";

export default function PracticeHubPage() {
  const router = useRouter();
  const { profile, loading: authLoading } = useAuth();

  useEffect(() => {
    if (!authLoading && !profile) {
      router.replace("/login");
    }
  }, [authLoading, profile, router]);
  const modes = [
    {
      title: "Previous-Year Questions (PYQ)",
      desc: "Practice authentic permitted NTA/NEET previous-year questions labeled strictly with exam year provenance.",
      href: "/student/quizzes?mode=pyq_practice",
      icon: FileText,
    },
    {
      title: "Weak Topics Accelerator",
      desc: "Targets chapters where your mastery score is below 65% with adaptive difficulty.",
      href: "/student/quizzes?mode=weak_topics",
      icon: Target,
    },
    {
      title: "Quick 10-Question Sprint",
      desc: "Rapid mixed-subject practice session with instant scoring and explanations.",
      href: "/student/quizzes?mode=quick_test",
      icon: Zap,
    },
    {
      title: "Mistake Notebook Retry",
      desc: "Re-solve incorrect questions from past mock exams and quizzes using spaced repetition.",
      href: "/student/mistakes",
      icon: RefreshCw,
    },
  ];

  return (
    <AppShell roleOverride="student">
      <div className="space-y-6">
        <PageHeader
          badge="Targeted Training"
          title="Practice & PYQ Hub"
          description="Supplement your daily 180-question OMR exam with focused drills."
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {modes.map((m) => {
            const Icon = m.icon;
            return (
              <Card key={m.title} className="flex flex-col justify-between hover:-translate-y-0.5">
                <CardHeader>
                  <div className="h-10 w-10 rounded-[12px] bg-primary/12 text-primary flex items-center justify-center">
                    <Icon className="h-5 w-5" />
                  </div>
                  <CardTitle className="mt-3">{m.title}</CardTitle>
                  <CardDescription>{m.desc}</CardDescription>
                </CardHeader>
                <CardContent>
                  <Link href={m.href}>
                    <Button className="w-full">
                      <BookOpen className="h-4 w-4" />
                      Launch Practice
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
