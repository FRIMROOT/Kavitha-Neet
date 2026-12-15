"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  BookOpenText,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  FileText,
  Flame,
  GraduationCap,
  HeartPulse,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  NotebookPen,
  RefreshCw,
  Settings,
  Sparkles,
  Target,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utilities/cn";
import { useAuth } from "@/components/layout/auth-provider";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  group: string;
  mobilePrimary?: boolean;
}

const STUDENT_NAV: NavItem[] = [
  { label: "Dashboard", href: "/student/dashboard", icon: LayoutDashboard, group: "Core", mobilePrimary: true },
  { label: "Daily Exam", href: "/student/exams", icon: FileText, group: "Core", mobilePrimary: true },
  { label: "Quizzes", href: "/student/quizzes", icon: Zap, group: "Practice", mobilePrimary: true },
  { label: "Practice", href: "/student/practice", icon: BookOpen, group: "Practice" },
  { label: "Subjects", href: "/student/subjects", icon: GraduationCap, group: "Practice" },
  { label: "Chapters", href: "/student/chapters", icon: NotebookPen, group: "Practice" },
  { label: "AI Teacher", href: "/student/teacher", icon: BookOpenText, group: "AI & Review", mobilePrimary: true },
  { label: "Mistakes", href: "/student/mistakes", icon: RefreshCw, group: "AI & Review" },
  { label: "Revision", href: "/student/revision", icon: Sparkles, group: "AI & Review" },
  { label: "Flashcards", href: "/student/flashcards", icon: Layers, group: "AI & Review" },
  { label: "Analytics", href: "/student/analytics", icon: BarChart3, group: "Progress" },
  { label: "Test History", href: "/student/history", icon: FileText, group: "Progress" },
  { label: "Scoreboard", href: "/student/scoreboard", icon: Trophy, group: "Progress" },
  { label: "Goals", href: "/student/goals", icon: Target, group: "Progress" },
  { label: "Achievements", href: "/student/achievements", icon: Award, group: "Progress" },
  { label: "Settings", href: "/student/settings", icon: Settings, group: "Account" },
];

const GUARDIAN_NAV: NavItem[] = [
  { label: "Overview", href: "/guardian/dashboard", icon: LayoutDashboard, group: "Student Progress", mobilePrimary: true },
  { label: "Analytics", href: "/guardian/analytics", icon: BarChart3, group: "Student Progress", mobilePrimary: true },
  { label: "Attendance", href: "/guardian/attendance", icon: CalendarCheck, group: "Student Progress", mobilePrimary: true },
  { label: "AI Monitor", href: "/guardian/ai-monitor", icon: Cpu, group: "AI & Automation", mobilePrimary: true },
  { label: "Question Bank", href: "/guardian/question-bank", icon: Database, group: "AI & Automation" },
  { label: "System Health", href: "/guardian/system-health", icon: HeartPulse, group: "AI & Automation" },
];

export function AppShell({
  children,
  roleOverride,
  distractionFree = false,
}: {
  children: React.ReactNode;
  roleOverride?: "student" | "guardian";
  distractionFree?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { profile, signOut, getIdToken } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeRole = roleOverride ?? profile?.role ?? "student";
  const navItems = activeRole === "guardian" ? GUARDIAN_NAV : STUDENT_NAV;
  const mobileItems = navItems.filter((i) => i.mobilePrimary).slice(0, 4);
  const groups = Array.from(new Set(navItems.map((n) => n.group)));

  const handleThemePersist = async (theme: "light" | "dark" | "system") => {
    try {
      const token = await getIdToken();
      if (!token) return;
      await fetch("/api/auth/me", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ theme }),
      });
    } catch {
      // Persisted locally via next-themes
    }
  };

  if (distractionFree) {
    return <div className="min-h-screen bg-background text-foreground">{children}</div>;
  }

  const handleSignOut = async () => {
    await signOut();
    router.push("/login");
  };

  return (
    <div className="min-h-screen flex bg-background text-foreground aurora-bg">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={cn(
          "no-print hidden lg:flex flex-col border-r border-border bg-card/80 backdrop-blur-xl transition-all duration-200 sticky top-0 h-screen z-30",
          collapsed ? "w-20" : "w-68"
        )}
      >
        <div className="flex items-center justify-between px-4 h-16 border-b border-border">
          <Link
            href={activeRole === "guardian" ? "/guardian/dashboard" : "/student/dashboard"}
            className="flex items-center gap-3 overflow-hidden"
          >
            <div className="h-9 w-9 shrink-0 rounded-[12px] bg-gradient-to-br from-[#4B2E83] via-[#6C44D9] to-[#9671F6] flex items-center justify-center text-white font-heading font-bold shadow-md">
              KN
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="font-heading font-bold text-sm truncate">Kavitha NEET AI</p>
                <p className="text-[11px] text-muted truncate">
                  {activeRole === "guardian" ? "Guardian Monitor" : "Student Portal"}
                </p>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="p-1.5 rounded-lg hover:bg-secondary/50 text-muted hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-4" aria-label="Main Navigation">
          {groups.map((grp) => (
            <div key={grp} className="space-y-1">
              {!collapsed && (
                <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-muted/80">
                  {grp}
                </p>
              )}
              {navItems
                .filter((i) => i.group === grp)
                .map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={collapsed ? item.label : undefined}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2.5 rounded-[14px] text-sm font-medium transition-all duration-150",
                        active
                          ? "bg-gradient-to-r from-[#6C44D9] to-[#9671F6] text-white shadow-[0_8px_18px_-6px_rgba(108,68,217,0.6)]"
                          : "text-muted hover:text-foreground hover:bg-secondary/45"
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-border space-y-2">
          {!collapsed && profile && (
            <div className="px-3 py-2.5 rounded-[16px] bg-secondary/40 border border-border/60 text-xs">
              <p className="font-semibold text-foreground truncate">{profile.displayName}</p>
              <p className="text-muted capitalize">{profile.role} Account</p>
            </div>
          )}
          <Button
            variant="ghost"
            size="sm"
            className={cn(
              "w-full justify-start text-muted hover:text-error",
              collapsed && "justify-center px-0"
            )}
            onClick={handleSignOut}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign out</span>}
          </Button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-20 h-16 border-b border-border bg-card/75 backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="h-8 w-8 rounded-[10px] bg-gradient-to-br from-[#4B2E83] to-[#9671F6] flex items-center justify-center text-white text-xs font-bold shadow-sm">
              KN
            </div>
            <span className="font-heading font-bold text-sm">Kavitha NEET AI</span>
          </div>

          <div className="hidden lg:flex items-center gap-2 text-xs text-muted">
            <Activity className="h-3.5 w-3.5 text-primary" />
            <span>Learn. Practice. Improve. Achieve.</span>
          </div>

          <div className="flex items-center gap-2.5">
            {profile && activeRole === "student" && (
              <Link href="/student/achievements">
                <Badge variant="default" className="hidden sm:inline-flex gap-1.5 py-1 px-3 cursor-pointer hover:brightness-105">
                  <Flame className="h-3.5 w-3.5 text-warning" />
                  <span className="font-mono-tabular">Lvl {profile.level}</span>
                  <span>•</span>
                  <span className="font-mono-tabular">{profile.totalXp} XP</span>
                </Badge>
              </Link>
            )}
            <ThemeToggle onThemeChange={handleThemePersist} />
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Sign out"
              onClick={handleSignOut}
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-28 lg:pb-10 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile All-Menu Slide-Over Sheet */}
      {mobileMenuOpen && (
        <div className="no-print lg:hidden fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end">
          <div className="glass-surface w-full rounded-t-[28px] p-5 max-h-[82vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-heading font-bold text-base">All Sections</p>
                <p className="text-xs text-muted capitalize">{activeRole} Portal</p>
              </div>
              <Button
                variant="outline"
                size="icon"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pb-4">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-2.5 p-3 rounded-[16px] border text-xs font-semibold transition-colors",
                      active
                        ? "bg-primary text-white border-primary"
                        : "border-border bg-card/85 text-foreground"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Floating Bottom Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="no-print lg:hidden fixed bottom-3 left-3 right-3 z-40 glass-surface rounded-[22px] px-2 py-1.5 shadow-xl flex items-center justify-around"
      >
        {mobileItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 px-2.5 py-1.5 rounded-[14px] text-[11px] font-medium transition-colors",
                active ? "text-primary bg-primary/12" : "text-muted"
              )}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-[64px]">{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 px-2.5 py-1.5 rounded-[14px] text-[11px] font-medium text-muted hover:text-foreground"
        >
          <Menu className="h-4 w-4" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
