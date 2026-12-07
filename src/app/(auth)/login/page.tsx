"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AlertCircle,
  ArrowRight,
  BrainCircuit,
  FileCheck2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/components/layout/auth-provider";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const LoginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

type LoginValues = z.infer<typeof LoginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const { profile, loading, firebaseConfigured, error, signInWithEmail } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const form = useForm<LoginValues>({
    resolver: zodResolver(LoginSchema),
    defaultValues: { email: "", password: "" },
  });

  useEffect(() => {
    if (!loading && profile) {
      router.replace(profile.role === "guardian" ? "/guardian/dashboard" : "/student/dashboard");
    }
  }, [loading, profile, router]);

  const onSubmit = async (values: LoginValues) => {
    setSubmitError(null);
    setSubmitting(true);
    try {
      const p = await signInWithEmail(values.email, values.password);
      if (p) {
        router.replace(p.role === "guardian" ? "/guardian/dashboard" : "/student/dashboard");
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen aurora-bg flex flex-col justify-between p-4 sm:p-8 relative overflow-hidden">
      {/* Ambient Lavender Mesh Orbs */}
      <div className="pointer-events-none absolute -top-36 -left-24 h-[420px] w-[420px] rounded-full bg-[#9671F6]/25 blur-3xl" />
      <div className="pointer-events-none absolute top-1/3 right-1/4 h-72 w-72 rounded-full bg-[#BCA6FF]/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-36 -right-24 h-[440px] w-[440px] rounded-full bg-[#4B2E83]/25 blur-3xl" />

      <header className="relative z-10 max-w-6xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-[15px] bg-gradient-to-br from-[#4B2E83] via-[#6C44D9] to-[#9671F6] flex items-center justify-center text-white font-heading font-bold shadow-[0_12px_24px_-8px_rgba(108,68,217,0.65)]">
            KN
          </div>
          <div>
            <p className="font-heading font-bold text-base tracking-tight">Kavitha NEET AI</p>
            <p className="text-xs text-muted">Learn. Practice. Improve. Achieve.</p>
          </div>
        </div>
        <ThemeToggle />
      </header>

      <main className="relative z-10 max-w-6xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center my-8">
        <section className="lg:col-span-6 space-y-6">
          <Badge variant="default" className="px-3.5 py-1 text-xs shadow-sm">
            <Sparkles className="h-3.5 w-3.5" />
            Automated Dual-Gemini NEET UG Platform
          </Badge>
          <h1 className="font-heading text-4xl sm:text-5xl font-bold tracking-tight leading-[1.1]">
            Daily 180-question OMR discipline, guided by AI.
          </h1>
          <p className="text-base text-muted leading-relaxed max-w-xl">
            You focus purely on studying and completing your daily 120-minute (+30-minute grace)
            full NEET examination. Our dual Gemini engines automatically assemble papers, evaluate
            uploaded OMR sheets, explain every mistake, and track mastery for your guardian.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <Card glass className="p-4 space-y-1">
              <FileCheck2 className="h-4 w-4 text-primary" />
              <p className="font-mono-tabular text-xl font-bold text-primary">180 Qs</p>
              <p className="text-[11px] text-muted">Booklet + 3-page A4 OMR</p>
            </Card>
            <Card glass className="p-4 space-y-1">
              <Lock className="h-4 w-4 text-primary" />
              <p className="font-mono-tabular text-xl font-bold text-primary">120 + 30m</p>
              <p className="text-[11px] text-muted">Server-enforced exam clock</p>
            </Card>
            <Card glass className="p-4 space-y-1">
              <BrainCircuit className="h-4 w-4 text-primary" />
              <p className="font-mono-tabular text-xl font-bold text-primary">2 Engines</p>
              <p className="text-[11px] text-muted">Core Exam & Learning AI</p>
            </Card>
          </div>
        </section>

        <section className="lg:col-span-6">
          <Card variant="glass" className="p-2 sm:p-3 relative overflow-hidden">
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#4B2E83] via-[#6C44D9] to-[#BCA6FF]" />
            <CardHeader>
              <CardTitle className="text-2xl">Sign in to Kavitha NEET AI</CardTitle>
              <CardDescription>
                Private single-account access — no public sign-up or external logins.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {!firebaseConfigured && (
                <div className="rounded-[16px] border border-warning/40 bg-warning/10 p-4 text-xs space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold text-warning">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>Firebase Environment Configuration Required</span>
                  </div>
                  <p className="text-muted">
                    Populate <code className="font-mono">NEXT_PUBLIC_FIREBASE_*</code> and{" "}
                    <code className="font-mono">FIREBASE_*</code> secrets in{" "}
                    <code className="font-mono">.env.local</code> (see{" "}
                    <code className="font-mono">.env.example</code>) to enable live authentication.
                  </p>
                </div>
              )}

              {(submitError || error) && (
                <div
                  role="alert"
                  className="rounded-[14px] border border-error/40 bg-error/10 p-3 text-sm text-error flex items-start gap-2"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{submitError || error}</span>
                </div>
              )}

              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="email" className="text-xs font-medium text-muted">
                    Email address
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-muted absolute left-3.5 top-3" />
                    <Input
                      id="email"
                      type="email"
                      placeholder="student@example.com"
                      className="pl-10"
                      {...form.register("email")}
                    />
                  </div>
                  {form.formState.errors.email && (
                    <p className="text-xs text-error">{form.formState.errors.email.message}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="password" className="text-xs font-medium text-muted">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-muted absolute left-3.5 top-3" />
                    <Input
                      id="password"
                      type="password"
                      placeholder="••••••••"
                      className="pl-10"
                      {...form.register("password")}
                    />
                  </div>
                  {form.formState.errors.password && (
                    <p className="text-xs text-error">{form.formState.errors.password.message}</p>
                  )}
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={!firebaseConfigured || submitting}
                >
                  <span>{submitting ? "Signing in..." : "Sign in"}</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>

              <div className="flex items-center justify-center gap-2 text-xs text-muted pt-1">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                <span>Restricted single-ID access verified on the server</span>
              </div>
            </CardContent>
          </Card>
        </section>
      </main>

      <footer className="relative z-10 text-center text-xs text-muted">
        Kavitha NEET AI • Built for focused daily NEET UG mastery
      </footer>
    </div>
  );
}
