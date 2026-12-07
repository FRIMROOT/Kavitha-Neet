"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/layout/auth-provider";
import { LoadingScreen } from "@/components/layout/loading-screen";

export default function HomePage() {
  const router = useRouter();
  const { profile, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!profile) {
      router.replace("/login");
    } else if (profile.role === "guardian") {
      router.replace("/guardian/dashboard");
    } else {
      router.replace("/student/dashboard");
    }
  }, [loading, profile, router]);

  return <LoadingScreen />;
}
