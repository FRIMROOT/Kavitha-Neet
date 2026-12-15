"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BellRing } from "lucide-react";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import type { WeeklyMockProgress } from "@/lib/scheduling/weekly-mocks";

type Progress = WeeklyMockProgress & { pendingAttemptId: string | null };
const WeeklyContext = createContext<Progress | null>(null);

export function WeeklyMockReminder({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const load = useAuthFetch();
  const pathname = usePathname();
  const [progress, setProgress] = useState<Progress | null>(null);
  const [dismissedDate, setDismissedDate] = useState("");
  const isStudent = profile?.role === "student";

  useEffect(() => {
    if (!isStudent) return;
    const controller = new AbortController();
    let request = 0;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      const sequence = ++request;
      void load<Progress>("/api/exams/weekly", { signal: controller.signal }).then((value) => {
        if (!controller.signal.aborted && request === sequence) setProgress(value);
      }).catch(() => undefined);
    };
    const visibility = () => { if (document.visibilityState === "visible") refresh(); };
    const interval = window.setInterval(refresh, 5 * 60_000);
    refresh();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("weekly-mock-updated", refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("weekly-mock-updated", refresh);
    };
  }, [isStudent, load]);

  const canRemind = isStudent && progress?.needsReminder && progress.dateKey !== dismissedDate && pathname !== "/student/teacher" && !pathname.startsWith("/student/exams/");
  const visible = canRemind && pathname !== "/student/exams";

  return (
    <WeeklyContext.Provider value={isStudent ? progress : null}>
      {children}
      {visible && progress && <aside role="status" className="no-print fixed bottom-24 right-3 z-50 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-primary/50 bg-card p-4 shadow-xl lg:bottom-6 lg:right-6">
        <p className="flex items-center gap-2 font-semibold"><BellRing className="h-4 w-4 text-primary motion-safe:animate-pulse" />{progress.dateKey === progress.sunday && !progress.sundayCompleted ? "Sunday mock is due" : "Full NEET mock reminder"}</p>
        <p className="mt-1 text-sm text-muted">{progress.due} {progress.due === 1 ? "mock remains" : "mocks remain"} this week.</p>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <Link className="font-semibold text-primary underline" href={progress.pendingAttemptId ? `/student/exams/omr?attemptId=${encodeURIComponent(progress.pendingAttemptId)}` : "/student/exams"}>{progress.pendingAttemptId ? "Finish OMR" : "Open Daily Exam"}</Link>
          <button type="button" className="underline" onClick={() => setDismissedDate(progress.dateKey)}>Dismiss today</button>
        </div>
      </aside>}
    </WeeklyContext.Provider>
  );
}

export function WeeklyMockSummary() {
  const progress = useContext(WeeklyContext);
  if (!progress) return null;
  return (
    <section className={`rounded-2xl border bg-card p-4 space-y-2 ${progress.needsReminder ? "border-primary/50" : "border-border"}`} aria-label="Weekly full mock requirement">
      <h2 className="font-semibold">Weekly full mocks</h2>
      <p className="text-sm">{Math.min(2, progress.weekdayCompleted)} / 2 Monday–Saturday · Sunday {progress.sundayCompleted ? "complete" : "required"}</p>
      {progress.remainingCarry > 0 && <p className="text-sm text-muted">{progress.remainingCarry} still due from earlier weeks.</p>}
      <p className="text-sm text-muted">{progress.due > 0 ? `${progress.due} remaining · Week ends ${progress.sunday} IST. Unfinished mocks carry to the next week.` : "All required mocks are complete for this week."}</p>
      {progress.pendingAttemptId && <Link className="inline-block text-sm font-semibold text-primary underline" href={`/student/exams/omr?attemptId=${encodeURIComponent(progress.pendingAttemptId)}`}>Finish a pending OMR</Link>}
    </section>
  );
}
