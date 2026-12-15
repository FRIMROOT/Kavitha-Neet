const CACHE_NAME = "neet-sprint-static-v2";
const STATIC_ASSETS = ["/manifest.json", "/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

const STUDY_LINKS = ["/student/dashboard", "/student/quizzes", "/student/practice", "/student/exams", "/student/revision"];

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let reminder;
  try { reminder = event.data.json(); } catch { return; }
  if (!reminder || !STUDY_LINKS.includes(reminder.path) || typeof reminder.title !== "string" || typeof reminder.body !== "string") return;
  event.waitUntil(self.registration.showNotification(reminder.title, {
    body: reminder.body, icon: "/android-icon-192.png", tag: reminder.tag,
    silent: false, vibrate: reminder.path === "/student/exams" ? [0, 240, 180, 240] : [0, 160],
    data: { path: reminder.path },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data?.path;
  if (!STUDY_LINKS.includes(path)) return;
  const url = new URL(path, self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
    const existing = windows.find((client) => client.url === url);
    if (existing) return existing.focus();
    return self.clients.openWindow(url);
  }));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // Strictly never cache API responses, answer keys, or examination data
  if (
    event.request.method !== "GET" ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/student/exams")
  ) {
    return;
  }

  if (STATIC_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(event.request).then((cached) => cached || fetch(event.request))
    );
  }
});
