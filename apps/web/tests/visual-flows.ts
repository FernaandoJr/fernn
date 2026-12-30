import { auditSidebarMotion } from "./sidebar-motion";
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
      if ([1024, 1280, 1440].includes(width))
        await auditSidebarMotion(page, theme + "-" + locale, labels.reception);
      if (index < 3) {
        const axe = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        expect(axe.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
        await page.keyboard.press("Control+k");
        const dialog = page.getByRole("dialog", { name: labels.findAll });
        await expect(dialog.getByRole("combobox")).toBeFocused();
        await expect(dialog).toBeInViewport({ ratio: 1 });
        await expect(dialog).toHaveCSS("animation-name", "none");
        await expect(dialog).toHaveCSS("opacity", "1");
        const overlay = page.locator('[data-slot="dialog-overlay"]');
        await expect(overlay).toHaveCSS("backdrop-filter", "blur(3px)");
        await expect(overlay).toHaveCSS("animation-name", "none");
        await expect(dialog).toHaveCSS("filter", "none");
        const paletteAudit = await new AxeBuilder({ page })
          .include("[role=dialog]")
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        expect(
          paletteAudit.violations.map((v) => [
            v.id,
            v.nodes.map((n) => [n.target, n.failureSummary]),
          ]),
        ).toEqual([]);
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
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
  const bell = header.getByRole("button", { name: en.noticeCenter });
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
  await expect(palette.locator("[cmdk-root]")).toHaveCount(1);
  const options = palette.getByRole("option");
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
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
  await auditWorkspace(page, db, id);
}

async function auditWorkspace(page: Page, db: Pool, id: string) {
  const header = page.locator("header");
  const selector = page.locator('[data-slot="sidebar-header"]').getByRole("combobox");
  const root = "/en-US/dashboard";
  const preference = async () =>
    (await page.context().cookies()).find((c) => c.name === "fernn_server")?.value;
  await db.query("UPDATE bridge.heartbeat SET seen=now()");
  await expect(header.getByRole("combobox")).toHaveCount(0);
  await expect(selector).toHaveAccessibleName(en.server + " · Installed");
  await expect(selector.locator("svg[data-icon='chevrons-up-down-line-duotone']")).toBeVisible();
  await expect(header.locator("button")).toHaveCount(5);
  for (const [i, icon] of [
    "svg[data-icon='panel-left-close-line-duotone']",
    "svg[data-icon='bell-line-duotone']",
    "svg[data-icon='sun-line-duotone']",
    "svg[data-icon='global-line-duotone']",
    "[data-slot=avatar]",
  ].entries()) {
    await expect(header.locator("button").nth(i).locator(icon).first()).toBeVisible();
  }
  await expect(header.locator("button").nth(3)).toHaveAccessibleName("EN · " + en.language);
  await selector.click();
  await page.getByRole("option", { name: "Invite only" }).click();
  const invite = "323456789012345678";
  await expect.poll(preference).toBe(invite + ".234567890123456789");
  await page.goto(root);
  await expect(selector).toHaveAttribute("title", "Invite only");
  const link = page.locator("main a");
  await expect(link).toHaveAttribute("href", /guild_id=323456789012345678/);
  await page.route(
    (url) => url.hostname === "discord.com" && url.searchParams.get("guild_id") === invite,
    (route) => route.fulfill({ contentType: "text/html", body: "<main>Cancel</main>" }),
  );
  await link.click();
  await expect(page).toHaveURL(/^https:\/\/discord\.com\/oauth2\/authorize/);
  await page.goBack();
  await expect(selector).toHaveAttribute("title", "Invite only");
  await page.goto(root + "/" + id + "/welcome?range=bad");
  await expect(page).toHaveURL(root + "/" + id + "/welcome?range=30d");
  await expect(selector).toHaveAttribute("title", "Installed");
  await expect(page.locator("main h1")).toHaveText(en.welcome);
  await expect(page.locator("main textarea").first()).toBeVisible();
  await expect(page.locator("[data-slot=chart]")).toHaveCount(0);
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", { name: en.findAll });
  const input = palette.getByRole("combobox");
  await input.fill(en.moderation);
  await page.keyboard.press("Alt+1");
  await expect(input).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main h1")).toHaveText(en.moderation);
  await page.keyboard.press("Control+k");
  await expect(input).toBeFocused();
  await page.keyboard.press("Alt+2");
  await expect(page.locator("main h1")).toHaveText(en.ranking);
  await page.goto(root + "/423456789012345678/overview");
  await expect(page.getByRole("alert").filter({ hasText: en.denied })).toBeVisible();
  await expect.poll(preference).toBeUndefined();
  await page.setViewportSize({ width: 390, height: 812 });
  await page.goto(root + "/" + id + "/overview");
  await expect(page.getByText(en.checkHealth)).toBeVisible();
  const toggle = header.getByRole("button", { name: en.toggleSidebar });
  const drawer = page.getByRole("dialog", { name: en.menu });
  const cdp = await page.context().newCDPSession(page);
  const times = [];
  try {
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    for (let i = 0; i < 3; i++) {
      // Wait for Radix to release the overlay and separate taps from double-tap gestures.
      await expect(page.locator("[data-slot=sheet-overlay]")).toHaveCount(0);
      await toggle.click({ trial: true });
      if (i > 0) await page.waitForTimeout(500);
      const rect = (await toggle.boundingBox())!;
      const start = Date.now();
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }],
      });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect(drawer).toBeVisible();
      times.push(Date.now() - start);
      await expect(drawer.getByRole("navigation", { name: en.menu })).toHaveCount(1);
      const tree = await drawer.ariaSnapshot();
      expect(tree).toContain(en.overview);
      if (times.length === 3)
        writeFileSync(
          "test-results/audit/interactions.json",
          JSON.stringify({ touchToVisibleMs: times, tree }, null, 2),
        );
      await page.keyboard.press("Escape");
      await expect(toggle).toBeFocused();
    }
  } finally {
    await cdp.detach();
  }
}
