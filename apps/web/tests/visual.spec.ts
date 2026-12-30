import { auditFlows } from "./visual-flows";
import { audit } from "./visual-compare";
import { test, expect, type Locator } from "@playwright/test";
import { Pool } from "pg";
import { dashboardData } from "./fixtures/dashboard";
import en from "../messages/en-US/common.json" with { type: "json" };
import { mkdirSync, writeFileSync } from "node:fs";

const squircle = /^(squircle|superellipse\(2\))$/;

async function expectSquircle(element: Locator, radius = "50%") {
  await expect(element).toHaveCSS("corner-top-left-shape", squircle);
  await expect(element).toHaveCSS("border-top-left-radius", radius);
  await expect(element).toHaveCSS("overflow", "hidden");
}

test("authenticated visual contract", async ({ page, baseURL }) => {
  test.skip(process.env.CI !== "true" || !!process.env.TEST_WEB_URL, "Disposable CI server only");
  test.setTimeout(270000);
  const local = process.env.FERNN_TEST_LOCAL === "true";
  expect(baseURL).toBe(local ? "http://localhost:3100" : "http://localhost:3000");
  const url =
    "postgresql://fernn_test:test_only@127.0.0.1:" + (local ? 55432 : 5432) + "/fernn_test";
  expect(process.env.WEB_DATABASE_URL).toBe(url);
  const db = new Pool({ connectionString: url });
  const data = dashboardData();
  const now = new Date().toISOString();
  data.admin!.diagnostics = {
    checkedAt: now,
    status: "attention",
    ping: 29,
    language: "en-US",
    issues: [{ code: "channelMissing", section: "welcome" }],
  };
  data.admin!.inbox = {
    more: false,
    unread: 1,
    items: [
      {
        id: "63ad3d27-8a1b-4429-a54a-a2b85bd16966",
        createdAt: now,
        section: "welcome",
        code: "channelMissing",
        read: false,
        resolved: false,
      },
    ],
  };
  try {
    await db.query(
      "CREATE SCHEMA IF NOT EXISTS bridge; CREATE TABLE IF NOT EXISTS bridge.heartbeat(seen timestamptz DEFAULT now(),guilds text[])",
    );
    await db.query("INSERT INTO bridge.heartbeat(guilds) VALUES ($1)", [[data.server.id]]);
    await page.route("https://discord.com/**", async (route) => {
      const oauth = new URL(route.request().url());
      const redirect = new URL(oauth.searchParams.get("redirect_uri")!);
      expect(redirect.href).toBe(baseURL + "/api/auth/callback/discord");
      redirect.searchParams.set("code", "ci-discord-consent");
      redirect.searchParams.set("state", oauth.searchParams.get("state")!);
      await route.fulfill({ status: 302, headers: { location: redirect.href } });
    });
    await page.route("**/api/dashboard/*", async (route) => {
      const action = route.request().postDataJSON() as { kind: string };
      expect(["read", "notice"]).toContain(action.kind);
      if (action.kind === "notice") {
        data.admin!.inbox!.items[0]!.read = true;
        data.admin!.inbox!.unread = 0;
      }
      await route.fulfill({ json: { ok: true, data } });
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.context().addCookies([{ name: "fernn_theme", value: "light", url: baseURL! }]);
    await page.goto("/en-US/dashboard");
    await page.locator("main").getByRole("button", { name: en.discordLogin }).click();
    await expect(page.getByText(en.checkHealth)).toBeVisible();
    await page.waitForLoadState("networkidle");
    const folder = "test-results/audit/";
    mkdirSync(folder, { recursive: true });
    const trigger = page.locator("header button").first();
    const ensureLoaded = () => expect(page.getByText(en.checkHealth)).toBeVisible();
    const selectors = {
      header: "header",
      main: "main",
      sidebar: "[data-slot=sidebar-container]",
      brand: "[data-slot=sidebar-header]",
      group: "[data-slot=sidebar-group-label]",
      search: "[aria-keyshortcuts]",
      toggle: "header button",
      avatar: "header button:not([role=combobox]) [data-slot=avatar]",
      theme: `header button[aria-label="${en.nightMode}"]`,
      bell: `header button[aria-label^="${en.noticeCenter}"]`,
      card: "main [data-slot=card]",
      title: "main h1",
      tabs: "main nav",
      item: "[data-slot=sidebar-content] nav button",
      dialog: "[role=dialog]",
      menu: "[role=menu]",
    };
    async function save(name: string) {
      await page.evaluate(() => document.fonts.ready);
      if (name.endsWith("320")) await trigger.hover();
      else if (!name.includes("-hover")) await page.mouse.move(1, 880);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        name,
      ).toBeLessThanOrEqual(0);
      await page.waitForTimeout(480);
      const boxes = await page.evaluate(
        (sel) =>
          Object.fromEntries(
            Object.entries(sel).map(([k, q]) => {
              const e = [...document.querySelectorAll(q)].find(
                (el) => el.getBoundingClientRect().width,
              );
              if (!e) return [k, null];
              const { x, y, width, height } = e.getBoundingClientRect(),
                s = getComputedStyle(e);
              return [
                k,
                {
                  x,
                  y,
                  width,
                  height,
                  font: s.fontSize,
                  color: s.color,
                  bg: s.backgroundColor,
                  radius: s.borderRadius,
                  weight: s.fontWeight,
                },
              ];
            }),
          ),
        selectors,
      );
      writeFileSync(folder + name + ".json", JSON.stringify({ boxes }));
      await page.screenshot({ path: folder + name + ".png", animations: "disabled" });
    }
    const navigationColors = () =>
      page
        .locator('[data-slot="sidebar-content"] :is(button, a) > svg[data-icon]')
        .evaluateAll((icons) => icons.map((icon) => getComputedStyle(icon).color));
    let palette: string[] = [];
    for (const theme of ["light", "dark"]) {
      await db.query("UPDATE bridge.heartbeat SET seen=now()");
      if (theme === "dark")
        await page.getByRole("button", { name: en.nightMode, exact: true }).click();
      for (const width of [1440, 1920, 1280, 1024, 992, 991, 900, 768, 767, 640, 639, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await ensureLoaded();
        await save(theme + width);
        for (const element of [page.locator(selectors.main), page.locator(selectors.header)]) {
          if (width >= 768) await expect(element).toHaveCSS("corner-top-right-shape", squircle);
          await expect(element).toHaveCSS("border-top-right-radius", width >= 768 ? "24px" : "0px");
        }
        if (width >= 768)
          await expect(trigger).toHaveAttribute("aria-expanded", String(width >= 992));
        if (width === 1440) {
          const colors = await navigationColors();
          expect(colors).toHaveLength(10);
          expect(new Set(colors).size).toBe(colors.length);
          if (theme === "dark") expect(colors).not.toEqual(palette);
          palette = colors;
          await save(theme + "-repeat1");
          await save(theme + "-repeat2");
          for (const [name, selector] of Object.entries({
            profile: "header button:has([data-slot=avatar]):not([role=combobox])",
            stores: '[data-slot="sidebar-header"] [role=combobox]',
            alerts: selectors.bell,
            commands: selectors.search,
          })) {
            await page.locator(selector).first().click();
            await save(theme + "-" + name);
            if (name === "profile") {
              await expectSquircle(page.locator(selectors.avatar));
              await expectSquircle(page.getByRole("menu").locator("[data-slot=avatar]"));
              const sub = page.getByRole("menuitem", { name: en.openAccount });
              await sub.hover();
              await expect(
                page.getByRole("menuitem", { name: en.profile, exact: true }),
              ).toBeVisible();
              const menus = await page
                .getByRole("menu")
                .evaluateAll((list) => list.map((m) => m.getBoundingClientRect().x));
              expect(menus).toHaveLength(2);
              const submenu = await page
                .getByRole("menuitem", { name: en.profile, exact: true })
                .evaluate((el) => el.closest('[role="menu"]')!.getBoundingClientRect().x);
              expect(submenu).toBeLessThan(Math.max(...menus));
              await page.keyboard.press("Escape");
            }
            if (name === "stores") {
              const installed = page.getByRole("option", { name: "Installed" });
              await expect(installed).toHaveAttribute("aria-current", "true");
              await expectSquircle(page.locator(selector), "20px");
              await expectSquircle(page.locator(selector).locator("[data-slot=avatar]"));
              await expectSquircle(installed.locator("[data-slot=avatar]"));
            }
            await page.keyboard.press("Escape");
            await page.waitForTimeout(240);
            if (name === "stores") {
              await expect(page.getByRole("dialog")).toBeHidden();
              await expect(page.locator(selector)).toBeFocused();
              await page.screenshot({
                path: folder + theme + "-stores-closed.png",
                animations: "disabled",
              });
            }
          }
          await page.keyboard.press("Control+b");
          await expect(trigger).toHaveAttribute("aria-expanded", "false");
          await save(theme + "-rail");
          expect(await navigationColors()).toEqual(palette);
          const compact = page.locator("[data-slot=sidebar-header] [role=combobox]");
          await expect(compact).toHaveCSS("width", "32px");
          await compact.click();
          await expect(page.getByRole("dialog")).toHaveAttribute("data-side", "right");
          await page.keyboard.press("Escape");
          await expect(compact).toBeFocused();
          await page.reload();
          await ensureLoaded();
          await expect(trigger).toHaveAttribute("aria-expanded", "false");
          const railGroup = page
            .getByRole("navigation", { name: en.menu })
            .getByRole("button", { name: en.roles, exact: true });
          await railGroup.hover();
          await expect(page.getByRole("tooltip")).toBeVisible();
          await save(theme + "-hover");
          await railGroup.click();
          await expect(page.getByRole("menu")).toBeVisible();
          await save(theme + "-popup");
          await page.keyboard.press("Escape");
          await page.context().clearCookies({ name: "sidebar_state" });
          await page.reload();
          await ensureLoaded();
          await expect(trigger).toHaveAttribute("aria-expanded", "true");
        }
        if (width === 390) {
          await page.locator("header button").first().click();
          await save(theme + "-drawer");
          expect(await navigationColors()).toEqual(palette);
          await page.keyboard.press("Escape");
          await expect(trigger).toBeFocused();
        }
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForTimeout(400);
    }
    const failures = audit(page.context().browser()!.version());
    await auditFlows(page, db, data.server.id);
    expect(failures).toEqual([]);
  } finally {
    await db.end();
  }
});
