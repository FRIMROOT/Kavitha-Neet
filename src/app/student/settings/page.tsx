"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { CheckCircle2, Shield } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/layout/auth-provider";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { TeachingLanguage, UserSettings } from "@/types/domain";

function SettingsForm({
  settings,
  onSaved,
}: {
  settings: UserSettings | null;
  onSaved: () => Promise<unknown>;
}) {
  const { theme, setTheme } = useTheme();
  const authFetch = useAuthFetch();

  const [language, setLanguage] = useState<TeachingLanguage>(settings?.teachingLanguage ?? "en");
  const [targetScore, setTargetScore] = useState(settings?.targetScore ?? 650);
  const [targetExamDate, setTargetExamDate] = useState(settings?.targetExamDate ?? "2027-05-02");
  const [dailyStudyMinutes, setDailyStudyMinutes] = useState(settings?.dailyStudyMinutes ?? 360);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    setSaveError(null);
    setSaving(true);
    try {
      await authFetch("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify({
          theme: (theme as "light" | "dark" | "system") || "system",
          teachingLanguage: language,
          targetScore,
          targetExamDate,
          dailyStudyMinutes,
        }),
      });
      await onSaved();
      setSaved(true);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted">Theme</label>
          <select
            value={theme || "system"}
            onChange={(e) => setTheme(e.target.value)}
            className="h-10 w-full rounded-[12px] border border-border bg-card px-3 text-sm"
          >
            <option value="light">Light Mode</option>
            <option value="dark">Dark Mode</option>
            <option value="system">System Default</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted">AI Teaching Language</label>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as TeachingLanguage)}
            className="h-10 w-full rounded-[12px] border border-border bg-card px-3 text-sm"
          >
            <option value="en">English (Default)</option>
            <option value="ta">Tamil Explanations</option>
            <option value="ta-en">Tamil-English Mixed</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted">Target NEET Score (180–720)</label>
          <Input
            type="number"
            min={180}
            max={720}
            value={targetScore}
            onChange={(e) => setTargetScore(Number(e.target.value))}
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted">Target NEET Exam Date</label>
          <Input
            type="date"
            value={targetExamDate}
            onChange={(e) => setTargetExamDate(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted">Daily Study Goal (Minutes)</label>
          <Input
            type="number"
            min={60}
            max={900}
            value={dailyStudyMinutes}
            onChange={(e) => setDailyStudyMinutes(Number(e.target.value))}
          />
        </div>
      </div>

      <div className="flex items-center gap-3 pt-2">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save Settings"}
        </Button>
        {saved && (
          <span className="text-xs text-success flex items-center gap-1">
            <CheckCircle2 className="h-4 w-4" /> Preferences saved
          </span>
        )}
        {saveError && (
          <span role="alert" className="text-xs text-error">
            {saveError}
          </span>
        )}
      </div>
    </form>
  );
}

export default function StudentSettingsPage() {
  const router = useRouter();
  const { profile, settings, loading: authLoading, refreshProfile } = useAuth();

  useEffect(() => {
    if (!authLoading && !profile) router.replace("/login");
  }, [authLoading, profile, router]);

  return (
    <AppShell roleOverride="student">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <Badge variant="default">Profile & Preferences</Badge>
          <h1 className="font-heading text-3xl font-bold mt-2">Settings</h1>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Preparation & AI Tutor Preferences</CardTitle>
            <CardDescription>Saved persistently in Firestore userSettings.</CardDescription>
          </CardHeader>
          <CardContent>
            <SettingsForm
              key={settings?.updatedAt ?? "default"}
              settings={settings}
              onSaved={refreshProfile}
            />
          </CardContent>
        </Card>

        <Card className="p-5 space-y-2">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Shield className="h-4 w-4 text-primary" />
            AI Privacy & Data Handling
          </div>
          <p className="text-xs text-muted leading-relaxed">
            Uploaded OMR sheets and AI Teacher doubt photos receive automatic image enhancement and
            are sent only to Google Gemini AI for bubble reading or tutoring explanations. Personal
            identifiers (email, phone, account secrets) are kept private and never included in AI
            requests.
          </p>
        </Card>
      </div>
    </AppShell>
  );
}
