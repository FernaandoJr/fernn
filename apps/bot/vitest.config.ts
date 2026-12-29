import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Integration suites each boot an isolated Postgres WASM engine.
    maxWorkers: 4,
    include: ["tests/**/*.test.ts"],
    restoreMocks: true,
    clearMocks: true,
    coverage: {
      provider: "v8",
      allowExternal: true,
      include: [
        "src/**/*.ts",
        "../../packages/database/{client,schema,repository,migrations}.ts",
        "../../packages/contract/settings.ts",
      ],
      exclude: ["src/index.ts", "src/cli/commands.ts", "src/cli/migrate.ts", "src/cli/language.ts"],
      reporter: ["text", "html", "lcov"],
      thresholds: { lines: 90, functions: 90, statements: 90, branches: 85 },
    },
  },
});
