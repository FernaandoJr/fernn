import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { measure, requestMetrics } from "@/lib/http/metrics";
import { ApiError } from "@/lib/http/errors";
it("keeps HTTP in domain services and server imports out of browser modules", () => {
  const violations: string[] = [];
  for (const folder of ["features", "stores", "app", "components", "hooks"]) {
    for (const file of readdirSync(folder, { recursive: true, encoding: "utf8" })) {
      if (!/\.tsx?$/.test(file) || file.endsWith("route.ts")) continue;
      const path = folder + "/" + file;
      const source = readFileSync(path, "utf8");
      if (/\bfetch\s*\(|from ["']axios|new XMLHttpRequest/.test(source)) violations.push(path);
      if (
        /["']use client["']/.test(source) &&
        /from ["'](?:pg|node:|.*(?:\.server|lib\/(?:session|bridge|auth))["'])/.test(source)
      )
        violations.push(path);
      if (folder === "components" && /\bpostJSON\(/.test(source)) violations.push(path);
    }
  }
  expect(violations).toEqual([]);
});
it("aggregates technical results without personal data or payloads", async () => {
  for (const error of [
    new ApiError("limited", 429),
    new ApiError("unavailable", 503),
    new ApiError("conflict"),
    new ApiError("cancelled"),
    new ApiError("network"),
  ]) {
    await expect(measure("moderate", () => Promise.reject(error))).rejects.toBe(error);
  }
  await measure(
    "moderate",
    () => Promise.resolve("private value"),
    () => true,
  );
  const stats = requestMetrics();
  expect(stats).toContainEqual(
    expect.objectContaining({
      operation: "moderate",
      attempts: 6,
      completed: 1,
      cancelled: 1,
      failed: 4,
      conflicts: 1,
      limited: 1,
      serverErrors: 1,
      uncertain: 3,
      network: 1,
    }),
  );
  expect(JSON.stringify(stats)).not.toContain("private value");
});
