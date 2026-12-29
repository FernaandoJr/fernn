import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.{ts,tsx}"],
    restoreMocks: true,
    clearMocks: true,
    coverage: {
      provider: "v8",
      thresholds: { statements: 60, branches: 54, functions: 60, lines: 63 },
      reporter: ["text", "html", "lcov"],
      include: [
        "lib/http/**/*.ts",
        "lib/query/**/*.ts",
        "features/**/*.{ts,tsx}",
        "stores/**/*.{ts,tsx}",
      ],
    },
  },
});
