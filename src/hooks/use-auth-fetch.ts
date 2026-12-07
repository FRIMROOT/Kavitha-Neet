"use client";

import { useCallback } from "react";
import { useAuth } from "@/components/layout/auth-provider";

export function useAuthFetch() {
  const { getIdToken } = useAuth();

  return useCallback(
    async <T = unknown>(url: string, init?: RequestInit): Promise<T> => {
      const token = await getIdToken();
      if (!token) {
        throw new Error("Not authenticated");
      }
      const headers = new Headers(init?.headers);
      headers.set("Authorization", `Bearer ${token}`);
      if (!(init?.body instanceof FormData) && !headers.has("Content-Type") && init?.body) {
        headers.set("Content-Type", "application/json");
      }

      const res = await fetch(url, { ...init, headers });
      const data = (await res.json().catch(() => ({}))) as T & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data;
    },
    [getIdToken]
  );
}
