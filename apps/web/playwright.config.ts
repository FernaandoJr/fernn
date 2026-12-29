import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 30000,
  use: {
    baseURL: process.env.TEST_WEB_URL ?? "http://localhost:3000",
    channel: process.env.CI ? "chromium" : "chrome",
  },
});
