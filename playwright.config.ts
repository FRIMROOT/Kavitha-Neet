import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  use: {
    baseURL: "http://localhost:3000",
    headless: true,
  },
  webServer: {
    command: "npm run dev -- -p 3000",
    url: "http://localhost:3000/login",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
