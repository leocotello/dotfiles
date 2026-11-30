import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://127.0.0.1:${PORT}`;

// The e2e suite runs against a production build with its own database and build directory, so it
// can run next to `next dev` without touching local data.
const serverEnv = {
  NEXT_DIST_DIR: ".next-e2e",
  DATABASE_URL: "file:./.data/e2e.db",
  APP_URL: baseURL,
  MARKET_DATA_PROVIDER: "demo",
  EMAIL_TRANSPORT: "dev",
  ENABLE_DEV_TOOLS: "true",
  ENABLE_DEMO_LOGIN: "true",
  // The suite signs up more accounts from 127.0.0.1 than the 10-per-hour limit allows.
  AUTH_IP_RATE_LIMITS: "false",
  PORT: String(PORT),
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: "npm run e2e:serve",
    url: baseURL,
    env: serverEnv,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
