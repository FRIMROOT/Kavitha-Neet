"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { BellRing } from "lucide-react";
import { useAuth } from "@/components/layout/auth-provider";
import { Button } from "@/components/ui/button";
import { useAuthFetch } from "@/hooks/use-auth-fetch";
import { getISTParts } from "@/lib/scheduling/ist-clock";

function encodeKey(key: ArrayBuffer | null) {
  if (!key) return "";
  return btoa(String.fromCharCode(...new Uint8Array(key))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function pushData(subscription: PushSubscription) {
  return { endpoint: subscription.endpoint, keys: { p256dh: encodeKey(subscription.getKey("p256dh")), auth: encodeKey(subscription.getKey("auth")) } };
}

export function AutomaticPhoneReminders() {
  const { profile } = useAuth();
  const load = useAuthFetch();
  const pathname = usePathname();
  const uid = profile?.role === "student" ? profile.uid : null;
  const [permission, setPermission] = useState<NotificationPermission | null>(null);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // The linked desktop session must never replace the student's push subscription.
    if (!uid || !/Android/i.test(navigator.userAgent) || !("serviceWorker" in navigator) || !("Notification" in window) || !("PushManager" in window)) return;
    let running = false;
    const controller = new AbortController();
    const recorded = `kavitha.automatic-reminders.${uid}.opened`;

    async function sync() {
      if (running || controller.signal.aborted || document.visibilityState !== "visible") return;
      setPermission(Notification.permission);
      if (Notification.permission !== "granted") return;
      const date = getISTParts().dateKey;
      running = true;
      try {
        const registration = await navigator.serviceWorker.getRegistration() ?? await navigator.serviceWorker.register("/sw.js");
        const ready = registration.active ? registration : await navigator.serviceWorker.ready;
        let subscription = await ready.pushManager.getSubscription();
        if (controller.signal.aborted) return;
        if (subscription && localStorage.getItem(recorded) === date) return;

        const post = (action: "opened" | "enable", current: PushSubscription) => load<{ matched: boolean }>("/api/student/reminders", {
          method: "POST", signal: controller.signal, body: JSON.stringify({ action, subscription: pushData(current) }),
        });
        const existing = subscription ? await post("opened", subscription) : null;
        if (!existing?.matched) {
          const { publicKey } = await load<{ publicKey: string | null }>("/api/student/reminders", { signal: controller.signal });
          if (!publicKey) throw new Error("Reminder registration unavailable.");
          if (subscription && encodeKey(subscription.options.applicationServerKey) !== publicKey) {
            await subscription.unsubscribe();
            subscription = null;
          }
          subscription ??= await ready.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
          await post("enable", subscription);
        }
        if (!controller.signal.aborted) {
          localStorage.setItem(recorded, date);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally { running = false; }
    }

    const refresh = () => void sync();
    queueMicrotask(refresh);
    const interval = window.setInterval(refresh, 5 * 60_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [uid, load, retry]);

  if (!uid || pathname !== "/student/dashboard" || permission === null || (permission === "granted" && !failed)) return null;
  return (
    <aside className="no-print fixed bottom-24 left-3 z-40 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-primary/45 bg-card p-4 text-sm shadow-xl lg:bottom-6 lg:left-72" aria-label="Android notification permission">
      <p className="flex items-center gap-2 font-semibold"><BellRing className="h-4 w-4 text-primary" /> Study reminders</p>
      <p className="mt-1 text-muted">{permission === "denied" ? "Allow notifications in Android to receive reminders when the app is closed." : "Quiz, practice and mock reminders run from 8 AM to 10 PM IST."}</p>
      {permission !== "denied" && <Button className="mt-2" size="sm" onClick={async () => {
        try {
          const result = permission === "default" ? await Notification.requestPermission() : permission;
          setPermission(result);
          if (result === "granted") setRetry((value) => value + 1);
        } catch { setFailed(true); }
      }}>{permission === "default" ? "Allow Android notifications" : "Retry registration"}</Button>}
    </aside>
  );
}
