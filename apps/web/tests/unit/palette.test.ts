import { expect, it } from "vitest";
import { paletteScore } from "@/features/dashboard/palette-search";

it("matches labels and parent paths in either order and prioritizes exact titles", () => {
  const score = (query: string) =>
    paletteScore("section:moderation", query, [
      "Moderação",
      "Administração / Segurança",
      "moderation",
    ]);
  expect(score("seguranca MOD")).toBeGreaterThan(0);
  expect(score("  mod seguranca  ")).toBe(score("seguranca mod"));
  expect(score("moderacao")).toBeGreaterThan(score("mod"));
  expect(score("moderation")).toBeGreaterThan(0);
  expect(score("mod fora")).toBe(0);
  expect(score("  ")).toBe(1);
  expect(paletteScore("command:rank", "/rank", ["/rank", "XP"])).toBe(1);
});
