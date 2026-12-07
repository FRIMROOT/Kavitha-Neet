import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "mobile", width: 390, height: 844 },
];

const PROTECTED_ROUTES = [
  "/student/dashboard",
  "/student/exams",
  "/student/exams/omr",
  "/student/quizzes",
  "/student/practice",
  "/student/subjects",
  "/student/chapters",
  "/student/teacher",
  "/student/mistakes",
  "/student/revision",
  "/student/flashcards",
  "/student/analytics",
  "/student/scoreboard",
  "/student/goals",
  "/student/achievements",
  "/student/settings",
  "/guardian/dashboard",
  "/guardian/analytics",
  "/guardian/attendance",
  "/guardian/ai-monitor",
  "/guardian/question-bank",
  "/guardian/system-health",
];

test.describe("Kavitha NEET AI Responsive Light & Dark E2E Verification", () => {
  test("serves valid PWA manifest and service worker", async ({ request }) => {
    const manifestRes = await request.get("/manifest.json");
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.name).toBe("Kavitha NEET AI");

    const swRes = await request.get("/sw.js");
    expect(swRes.status()).toBe(200);
    expect(await swRes.text()).toContain("neet-sprint-static");
  });

  for (const vp of VIEWPORTS) {
    test(`renders cleanly on ${vp.name} (${vp.width}x${vp.height}) in light and dark themes and guards all routes`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/login");

      await expect(
        page.getByRole("heading", { name: /Daily 180-question OMR discipline/i })
      ).toBeVisible();
      await expect(page.getByText(/Sign in to Kavitha NEET AI/i)).toBeVisible();
      await expect(page.getByRole("button", { name: /Continue with Google/i })).toHaveCount(0);
      await expect(page.getByLabel(/Email address/i)).toBeVisible();
      await expect(page.getByLabel(/Password/i)).toBeVisible();

      const overflowLight = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflowLight).toBe(false);

      // Cycle ThemeToggle into light & dark explicitly and check html class
      const themeBtn = page.getByRole("button", { name: /Theme:/i });
      await expect(themeBtn).toBeVisible();
      await themeBtn.click(); // system -> light
      await themeBtn.click(); // light -> dark
      const hasDarkClass = await page.evaluate(() =>
        document.documentElement.classList.contains("dark")
      );
      expect(hasDarkClass).toBe(true);

      const overflowDark = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflowDark).toBe(false);

      // Verify every protected route loads cleanly and redirects unauthenticated sessions to /login without 500s
      for (const route of PROTECTED_ROUTES) {
        const resp = await page.goto(route);
        expect(resp?.status(), `Unexpected status on ${route}`).toBeLessThan(500);
        await expect(page).toHaveURL(/\/login/, { timeout: 7000 });
      }

      expect(errors).toEqual([]);
    });
  }
});
