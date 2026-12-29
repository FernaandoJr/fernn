import { groups } from "../features/dashboard/sections";
import { expect, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import type { Pool } from "pg";
import { writeFileSync } from "node:fs";
import en from "../messages/en-US/common.json" with { type: "json" };
import es from "../messages/es-ES/common.json" with { type: "json" };
import pt from "../messages/pt-BR/common.json" with { type: "json" };
export async function auditFlows(page: Page, db: Pool, id: string) {
  const results = [];
  const toggle = page.locator("header button").first();
  const header = page.locator("header");
  const panel = "/dashboard/" + id + "/overview";
  const viewport = [320, 390, 639, 640, 767, 768, 900, 991, 992, 1024, 1280, 1440, 1920];
  const locales = [
    ["pt-BR", pt],
    ["es-ES", es],
    ["en-US", en],
  ] as const;
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const theme of ["light", "dark"]) {
    await page.context().clearCookies({ name: "sidebar_state" });
    await page
      .context()
      .addCookies([{ name: "fernn_theme", value: theme, url: new URL(page.url()).origin }]);
    for (const [index, width] of viewport.entries()) {
      const [locale, labels] = locales[index === 12 ? 2 : index % 3]!;
      await db.query("UPDATE bridge.heartbeat SET seen=now()");
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/" + locale + panel + "?range=7d", { waitUntil: "domcontentloaded" });
      await expect(page.getByText(labels.checkHealth)).toBeVisible();
      await expect(page.locator("[data-panel]")).toHaveAttribute("data-panel", theme);
      await expect(toggle).toHaveAttribute("aria-expanded", String(width >= 992));
      await expect(page.locator("main h1")).toHaveText(labels.overview);
      await expect(page.locator("main [data-slot=chart] svg").first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const measurement = await page.evaluate(() => {
        const controls = [...document.querySelectorAll("header button")]
          .map((b) => b.getBoundingClientRect())
          .filter((b) => b.width);
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          overlap: controls.some((c, i) => i > 0 && c.left < controls[i - 1]!.right),
          header: document.querySelector("header")!.getBoundingClientRect().height,
          card: document.querySelector("main [data-slot=card]")!.getBoundingClientRect().width,
        };
      });
      expect(measurement.overflow).toBeLessThanOrEqual(0);
      expect(measurement.overlap).toBe(false);
      expect(measurement.header).toBe(48);
      results.push({ width, theme, locale, ...measurement });
      if (index < 3) {
        const axe = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        expect(axe.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
        const observed = [];
        for (const key of groups.flatMap((g) => g.items)) {
          await page.evaluate(
            (path) => history.pushState(null, "", path),
            "/" + locale + "/dashboard/" + id + "/" + key,
          );
          await expect(page.locator("main h1")).toHaveText(labels[key]);
          await expect(page.getByTestId("dashboard-section")).toBeVisible();
          await expect(page.locator('main [data-slot="skeleton"][aria-busy=true]')).toHaveCount(0);
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          );
          expect(overflow, theme + " " + locale + " " + key).toBeLessThanOrEqual(0);
          observed.push({ key, overflow });
        }
        writeFileSync(
          "test-results/audit/sections-" + theme + "-" + locale + ".json",
          JSON.stringify(observed),
        );
      }
    }
  }
  writeFileSync("test-results/audit/direct.json", JSON.stringify(results, null, 2));
  const bell = header.locator("button:has(.lucide-bell)");
  await bell.click();
  await expect(page.getByText(en.noticeUnread.replace("{count}", "1"))).toBeVisible();
  await page.getByText(en.noticeAll).click();
  await expect(page.getByText(en.noticeUnread.replace("{count}", "0"))).toBeVisible();
  await page.getByText(en.noticeList).click();
  await expect(page.getByRole("dialog", { name: en.noticeList })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(bell).toBeFocused();
  const search = page.locator("[aria-keyshortcuts]").first();
  await search.focus();
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", { name: en.findAll });
  await expect(palette).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(search).toBeFocused();
  await page.getByLabel(en.hideGuide).click();
  await expect(page.getByText(en.setupGuide)).toHaveCount(0);
  await page.keyboard.press("Control+k");
  await palette.getByRole("combobox").fill(en.setupGuide);
  await page.keyboard.press("Enter");
  await expect(page.getByText(en.setupGuide)).toBeVisible();
  const nav = page.getByRole("navigation", { name: en.menu });
  for (const group of [en.reception, en.records]) {
    await nav.getByRole("button", { name: group, exact: true }).click();
  }
  await expect(nav.getByRole("button", { name: en.audit, exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: en.welcome, exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 520 });
  await header.getByRole("button", { name: en.accountMenu, exact: true }).click();
  await expect(page.getByRole("menuitem", { name: en.profile, exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => {
    document.documentElement.style.zoom = "200%";
  });
  await expect(page.locator("main h1")).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.style.zoom = "";
  });
}
