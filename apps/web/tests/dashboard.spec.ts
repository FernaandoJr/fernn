import { test, expect } from "@playwright/test";
import { Pool } from "pg";
import { sample } from "../lib/demo";
import pt from "../messages/pt-BR/common.json" with { type: "json" };

const local = "postgresql://fernn_test:test_only@127.0.0.1:5432/fernn_test";
const origin = "http://localhost:3000";
const installed = "523456789012345678";

test("Discord callback, server filtering, permission loss and logout in the packaged site", async ({
  page,
  baseURL,
}) => {
  test.skip(process.env.CI !== "true" || !!process.env.TEST_WEB_URL, "Isolated CI only");
  expect(baseURL).toBe(origin);
  if (process.env.WEB_DATABASE_URL !== local) throw Error("Expected disposable PostgreSQL");
  const pool = new Pool({ connectionString: local });
  try {
    await pool.query(`
      CREATE SCHEMA bridge;
      CREATE TABLE bridge.heartbeat(seen timestamptz DEFAULT now(), guilds text[]);
      CREATE TABLE bridge.requests(id uuid PRIMARY KEY, actor text, guild text, action jsonb, created timestamptz DEFAULT now(), response jsonb);
    `);
    await pool.query("INSERT INTO bridge.heartbeat(guilds) VALUES ($1)", [[installed]]);
    await page.route("https://discord.com/**", async (route) => {
      const url = new URL(route.request().url());
      expect(url.pathname).toMatch(/^\/(api\/)?oauth2\/authorize$/);
      const callback = new URL(url.searchParams.get("redirect_uri")!);
      expect(callback.href).toBe(origin + "/api/auth/callback/discord");
      callback.searchParams.set("state", url.searchParams.get("state")!);
      callback.searchParams.set("code", "ci-discord-consent");
      await route.fulfill({ status: 302, headers: { location: callback.href } });
    });
    const respond = async (admin: boolean) => {
      const data = sample();
      if (!admin) delete data.admin;
      await expect
        .poll(async () => {
          const result = await pool.query<{ actor: string; guild: string; action: unknown }>(
            "UPDATE bridge.requests SET response=$1 WHERE response IS NULL RETURNING actor,guild,action",
            [{ ok: true, data }],
          );
          return result.rows;
        })
        .toEqual([{ actor: "234567890123456789", guild: installed, action: { kind: "read" } }]);
    };
    await page.goto("/pt-BR/dashboard");
    await page.locator("main").getByRole("button", { name: pt.login }).click();
    const selector = page.getByRole("combobox", { name: pt.server });
    await expect(selector).toHaveText("Installed");
    await selector.click();
    await expect(page.getByRole("option")).toHaveText(["Installed", "Invite only"]);
    await page.keyboard.press("Escape");
    await respond(true);
    const stats = page.getByRole("button", { name: pt.statistics, exact: true });
    await stats.click();
    await page.getByRole("button", { name: pt.refresh }).click();
    await respond(false);
    await expect(page.getByRole("alert").filter({ hasText: pt.denied })).toBeVisible();
    await page.getByRole("button", { name: pt.overview }).click();
    await expect(stats).toHaveCount(0);
    await selector.click();
    await page.getByRole("option", { name: "Invite only" }).click();
    await expect(page.locator("main a")).toHaveAttribute("href", /guild_id=323456789012345678/);
    await page.getByRole("button", { name: pt.logout }).click();
    await expect(page).toHaveURL(origin + "/pt-BR");
    const after = await page.request.post("/api/dashboard/" + installed, {
      headers: { origin },
      data: { kind: "read" },
    });
    expect(after.status()).toBe(403);
    expect((await pool.query("SELECT id FROM web.session")).rowCount).toBe(0);
  } finally {
    await pool.end();
  }
});
