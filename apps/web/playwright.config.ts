import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 30000,
  use: {
    baseURL:
      process.env.TEST_WEB_URL ??
      (process.env.FERNN_TEST_LOCAL === "true" ? "http://localhost:3100" : "http://localhost:3000"),
    ...(process.env.FERNN_TEST_LOCAL === "true"
      ? {}
      : { channel: process.env.CI ? "chromium" : "chrome" }),
  },
});
