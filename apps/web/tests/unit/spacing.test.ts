import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve, relative } from "node:path";
import { it, expect } from "vitest";

it("keeps dashboard spacing on the 4/8/12/16/24/32/48 px scale", () => {
  const checked = new Set<string>();
  const invalid: string[] = [];
  const sizes = new Set(["0", "1", "2", "3", "4", "6", "8", "12"]);
  function visit(file: string) {
    if (checked.has(file)) return;
    checked.add(file);
    const source = readFileSync(file, "utf8");
    const spacing =
      /(?<![\w-])(?:[pm][xytbrlse]?|gap(?:-[xy])?|space-[xy])-(\d+(?:\.\d+)?|px|\[[^\]\s]+\])(?![\w.])/g;
    for (const [token, size] of source.matchAll(spacing)) {
      if (!sizes.has(size!)) invalid.push(relative(".", file) + " " + token);
    }
    for (const [, specifier] of source.matchAll(
      /(?:from\s+|import\(\s*)["']((?:@\/|\.)[^"']+)["']/g,
    )) {
      const base = specifier!.startsWith("@/")
        ? resolve(specifier!.slice(2))
        : resolve(dirname(file), specifier!);
      const next = [
        base + ".tsx",
        base + ".ts",
        resolve(base, "index.tsx"),
        resolve(base, "index.ts"),
      ].find((p) => existsSync(p));
      if (next) visit(next);
    }
  }
  visit(resolve("components/dashboard.tsx"));
  expect(checked.has(resolve("components/ui/button.tsx"))).toBe(true);
  expect(invalid).toEqual([]);
});
