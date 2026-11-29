import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE_URL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const FROZEN_NOW = process.env.APP_NOW ?? "2026-11-01T12:00:00+05:30";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [["list"]],
  use: {
    baseURL: BASE_URL,
    timezoneId: "Asia/Kolkata",
    locale: "en-IN",
    trace: "on-first-retry",
  },
  expect: {
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.01,
      animations: "disabled",
    },
  },
  projects: [
    {
      name: "chromium",
      use: {
        browserName: "chromium",
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `pnpm exec next start -H 127.0.0.1 -p ${PORT}`,
        url: `${BASE_URL}/api/health`,
        reuseExistingServer: false,
        timeout: 60_000,
        env: {
          ...process.env,
          TZ: "Asia/Kolkata",
          APP_NOW: FROZEN_NOW,
          DEMO_MODE: process.env.DEMO_MODE ?? "1",
          REVALIDATE_SECRET: process.env.REVALIDATE_SECRET ?? "ci-revalidate-secret",
          DATABASE_URL:
            process.env.DATABASE_URL ?? "postgresql://postgres@127.0.0.1:54329/rigcraft",
        },
      },
});
