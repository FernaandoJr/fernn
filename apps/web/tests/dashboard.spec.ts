import { groups } from "../features/dashboard/sections";
import { test, expect } from "@playwright/test";
import { Pool } from "pg";
import { readFileSync } from "node:fs";
import { CompactEncrypt, importSPKI } from "jose";
import { createHash, randomUUID } from "node:crypto";
import { mediaEnvelope } from "@fernn/contract";
import { dashboardData } from "./fixtures/dashboard";
import { AxeBuilder } from "@axe-core/playwright";
import pt from "../messages/pt-BR/common.json" with { type: "json" };

const isolated = process.env.FERNN_TEST_LOCAL === "true";
const local = isolated
  ? "postgresql://fernn_test:test_only@127.0.0.1:55432/fernn_test"
  : "postgresql://fernn_test:test_only@127.0.0.1:5432/fernn_test";
const origin = isolated ? "http://localhost:3100" : "http://localhost:3000";
const installed = "523456789012345678";

test("Discord callback, server filtering, permission loss and logout in the packaged site", async ({
  page,
  baseURL,
}) => {
  test.skip(process.env.CI !== "true" || !!process.env.TEST_WEB_URL, "Isolated CI only");
  test.setTimeout(90000);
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
    let alternate = false;
    await page.route("https://discord.com/**", async (route) => {
      const url = new URL(route.request().url());
      expect(url.pathname).toMatch(/^\/(api\/)?oauth2\/authorize$/);
      const callback = new URL(url.searchParams.get("redirect_uri")!);
      expect(callback.href).toBe(origin + "/api/auth/callback/discord");
      callback.searchParams.set("state", url.searchParams.get("state")!);
      callback.searchParams.set("code", alternate ? "ci-second-account" : "ci-discord-consent");
      await route.fulfill({ status: 302, headers: { location: callback.href } });
    });
    const requests: string[] = [];
    page.on("request", (req) => {
      const url = new URL(req.url());
      if (url.origin !== origin) return;
      if (url.pathname.startsWith("/api/dashboard/"))
        requests.push(String((req.postDataJSON() as { kind: string }).kind));
      if (url.pathname.startsWith("/api/media/")) requests.push("media");
    });
    async function measure(step: string) {
      const result = await pool.query<{ kind: string }>(
        "SELECT action->>'kind' AS kind FROM bridge.requests ORDER BY created",
      );
      const jobs = result.rows.map((row) => row.kind);
      console.log("dashboard.measure", step, requests.join(","), jobs.length);
      expect(jobs).toEqual(requests);
    }
    const respond = async (admin: boolean) => {
      const data = dashboardData();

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
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript(() => {
      const shifts: number[] = [];
      Object.assign(window, { shifts });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (
            "hadRecentInput" in e &&
            !e.hadRecentInput &&
            "value" in e &&
            typeof e.value === "number"
          )
            shifts.push(e.value);
        }
      }).observe({ type: "layout-shift", buffered: true });
    });

    await page.goto("/pt-BR/dashboard");
    await page.locator("main").getByRole("button", { name: pt.discordLogin }).click();
    const selector = page.locator(
      'header [role=combobox], [data-slot="sidebar-header"] [role=combobox]',
    );
    const toggle = page.getByRole("button", { name: pt.toggleSidebar });
    const menu = page.getByRole("dialog", { name: pt.menu });
    await respond(true);
    await expect(page.locator("header [role=combobox]")).toBeVisible();
    await expect(selector).toHaveAccessibleName(pt.server + " · Installed");
    await expect(selector).toHaveAttribute("title", "Installed");
    await expect(selector.getByText("Installed")).toHaveCSS("font-size", "16px");
    await expect(selector.locator('[data-slot="avatar"]')).toHaveCSS("width", "32px");
    await selector.click();
    await expect(page.getByRole("option")).toHaveCount(2);
    for (const name of ["Installed", "Invite only"])
      await expect(page.getByRole("option", { name, exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(selector).toBeFocused();
    await expect(menu).toHaveCount(0);
    await selector.click();
    await page.getByRole("option", { name: "Installed" }).click();
    await expect(menu).toHaveCount(0);
    await expect(page.getByRole("contentinfo")).toHaveCount(0);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    async function openSection(name: string) {
      await toggle.click();
      const group = groups.find((g) => g.items.some((k) => pt[k] === name))!;
      const nav = menu.getByRole("navigation");
      if (group.items.length > 1) {
        const parent = nav.getByRole("button", {
          name: pt[group.title],
          exact: true,
          expanded: false,
        });
        if (await parent.count()) await parent.click();
      }
      await nav.getByRole("button", { name, exact: true }).last().click();
      await expect(menu).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    }
    await test.step("Mobile chart stability, accessibility and resource size", async () => {
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[data-slot="chart"] svg').first()).toBeVisible();
      await expect(page.getByRole("table", { name: pt.ranking })).toHaveCount(0);
      const range = page.getByRole("button", { name: new RegExp(pt.dataWindow) });
      await expect(range).toHaveCount(1);
      await range.click();
      const picker = page.locator("[data-slot=popover-content]");
      await expect(picker).toHaveCSS("opacity", "1");
      const menuAudit = await new AxeBuilder({ page })
        .include("[data-slot=popover-content]")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(menuAudit.violations.map((v) => [v.id, v.nodes.map((n) => n.failureSummary)])).toEqual(
        [],
      );
      await page.getByRole("button", { name: pt.week, exact: true }).click();
      await expect(picker).toHaveCount(0);
      await expect(range).toContainText(pt.week);
      await expect(page).toHaveURL(/range=7d$/);
      await page.goBack();
      await expect(page).not.toHaveURL(/range=7d$/);
      await expect(range).toContainText(pt.month);
      await page.goForward();
      await expect(range).toContainText(pt.week);
      const cls = await page.evaluate(() =>
        (window as Window & typeof globalThis & { shifts: number[] }).shifts.reduce(
          (a, b) => a + b,
          0,
        ),
      );
      expect(cls).toBeLessThan(0.1);
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
      const bytes = await page.evaluate(() =>
        performance
          .getEntriesByType("resource")
          .reduce((n, e) => n + (e as PerformanceResourceTiming).transferSize, 0),
      );
      console.log("dashboard.resources", { bytes, cls });
      expect(bytes).toBeLessThan(1600000);
      await page.getByRole("button", { name: pt.viewRanking }).click();
      const table = page.getByRole("table", { name: pt.ranking });
      await expect(table).toBeVisible();
      const search = page.getByRole("textbox", { name: pt.searchTable });
      await search.fill("amelie");
      const row = table.getByRole("button", { name: /Amélie/ });
      await row.focus();
      await page.keyboard.press("Enter");
      const sheet = page.getByRole("dialog", { name: pt.ranking });
      await expect(sheet.getByText(pt.detailsSelf)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(row).toBeFocused();
      await expect(search).toHaveValue("amelie");
      await search.clear();
      await measure("entry");
      expect(requests).toEqual(["read"]);
    });
    const replyTo = async (expected: object, data = dashboardData()) => {
      await expect
        .poll(
          async () =>
            (
              await pool.query<{ action: unknown }>(
                "UPDATE bridge.requests SET response=$1 WHERE response IS NULL RETURNING action",
                [{ ok: true, data }],
              )
            ).rows,
        )
        .toEqual([{ action: expected }]);
    };
    await test.step("Mobile sections, attachment removal and reaction source", async () => {
      await expect(page.getByTestId("dashboard-section")).toBeVisible();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await toggle.click();
      const titles = groups.flatMap((g) => g.items.map((k) => pt[k]));
      expect(new Set(titles).size).toBe(18);
      await expect(
        menu.getByRole("navigation").getByRole("button", { expanded: false }).first(),
      ).toBeVisible();
      await menu.getByRole("button", { name: pt.close, exact: true }).click();
      await expect(menu).toHaveCount(0);
      for (const title of titles) {
        await openSection(title);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          375,
        );
      }
      await openSection(pt.welcome);
      await expect(page).toHaveURL(origin + "/pt-BR/dashboard/" + installed + "/welcome");
      await page.locator("textarea").fill("Rascunho");
      await openSection(pt.roles);
      await page.goBack();
      await expect(page.locator("textarea")).toHaveValue("Rascunho");
      await page.goForward();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(pt.roles);
      await openSection(pt.welcome);
      await expect(page.locator("textarea")).toHaveValue("Rascunho");
      await page.getByRole("button", { name: pt.discardChanges }).click();
      await expect(page.locator("textarea")).toHaveValue(
        dashboardData().admin!.settings.welcome.text,
      );
      await measure("sections");
      expect(requests).toEqual(["read"]);
      const image = page.getByLabel(pt.image);
      await image.setInputFiles({
        name: "invalid.png",
        mimeType: "image/png",
        buffer: Buffer.alloc(511),
      });
      await expect(page.getByText(pt.invalidImage)).toBeVisible();
      await expect(image).toHaveAccessibleDescription(pt.invalidImage);
      await image.setInputFiles("public/vale.webp");
      const preview = page.getByRole("img", { name: pt.preview });
      await expect(preview).toHaveAttribute("src", /^blob:/);
      await expect
        .poll(() => preview.evaluate((el: HTMLImageElement) => el.naturalWidth))
        .toBeGreaterThan(0);
      await page.getByRole("button", { name: pt.remove }).click();
      await expect(preview).toHaveCount(0);
      await page.locator("textarea").fill("Olá, {user}!");
      await expect(page.getByTestId("greeting-preview")).toContainText("Olá, @Luna!");

      const updated = dashboardData();
      const welcome = updated.admin!.settings.welcome;
      welcome.text = "Olá, {user}!";
      const request = { ...welcome, image: null };
      welcome.revision++;
      await page.getByRole("button", { name: pt.save }).click();
      await replyTo(request, updated);
      await expect(page.getByRole("status")).toHaveText(pt.saved);
      await measure("save");
      expect(requests).toEqual(["read", "welcome"]);
      await openSection(pt.reaction);
      await page.getByRole("combobox", { name: "Origem da mensagem" }).click();
      await page.getByRole("option", { name: "Mensagem existente" }).click();
      await expect(page.getByLabel("ID da mensagem existente")).toBeVisible();
      await expect(page.getByLabel("Título da nova mensagem")).toHaveCount(0);
    });
    await test.step("Review and cancel before confirming moderation", async () => {
      await openSection(pt.moderation);
      const reason = page.getByLabel("Motivo");
      const target = page.getByLabel("ID do membro");
      const controlWidth = await page
        .getByRole("combobox", { name: "Ação" })
        .evaluate((el) => el.getBoundingClientRect().width);
      for (const input of [reason, target]) {
        expect(await input.evaluate((el) => el.getBoundingClientRect().width)).toBe(controlWidth);
      }
      await target.fill("123456789012345678");
      await page.getByLabel("Motivo").fill("Test");
      await page.getByRole("button", { name: "Revisar ação" }).click();
      await page.getByRole("button", { name: "Cancelar" }).click();
      await expect(page.getByLabel("Motivo")).toHaveValue("Test");
      await page.getByRole("button", { name: "Revisar ação" }).click();
      await page.getByRole("button", { name: "Confirmar ação" }).click();

      await expect(page.getByText(pt.operationPending)).toBeVisible();
      await expect
        .poll(
          async () =>
            (
              await pool.query(
                "SELECT id FROM bridge.requests WHERE action->>'kind'='moderate' AND response IS NULL",
              )
            ).rowCount,
        )
        .toBe(1);
      const { rows } = await pool.query<{ operation: string }>(
        "SELECT action->>'operationId' AS operation FROM bridge.requests WHERE action->>'kind'='moderate' AND response IS NULL",
      );
      const operationId = rows[0]!.operation;
      expect(operationId).toMatch(/^[a-f0-9-]{36}$/);
      const moderated = dashboardData();
      const entry = {
        id: "123456789012345675",
        operationId,
        status: "done" as const,
        action: "warn",
        actorId: "234567890123456789",
        targetId: "123456789012345678",
        createdAt: new Date().toISOString(),
      };
      moderated.admin!.cases.unshift(entry);
      moderated.admin!.operation = entry;
      await replyTo(
        {
          kind: "moderate",
          operationId,
          target: "123456789012345678",
          reason: "Test",
          operation: "warn",
          minutes: 10,
          confirmed: true,
        },
        moderated,
      );
      await expect(page.getByText(pt.operationDone, { exact: true })).toHaveCount(1);
      await expect(page.getByText(pt.operationPending)).toHaveCount(0);
      await expect(page.getByRole("status")).toHaveText(pt.moderationDone);
    });
    await test.step("Rank theme and color returned by the bot", async () => {
      await openSection(pt.card);
      await page.getByRole("combobox", { name: "Tema" }).click();
      await page.getByRole("option", { name: "Lagoa" }).click();
      const accent = page.getByLabel(pt.accent, { exact: true });
      await expect(accent).toHaveValue("#7FF7CD");
      await accent.fill("tomato");
      await accent.press("Escape");
      await expect(accent).toHaveValue("#7FF7CD");
      await page.getByRole("button", { name: pt.pickerOpenPicker }).click();
      const picker = page.getByRole("dialog", { name: pt.pickerPanelLabel });
      await expect(picker).toBeInViewport({ ratio: 1 });
      const area = picker.getByRole("slider", { name: pt.pickerArea, exact: true });
      await area.click({ position: { x: 80, y: 60 } });
      const selected = await accent.inputValue();
      const hue = picker.getByRole("slider", { name: pt.pickerHue });
      const before = await hue.getAttribute("aria-valuenow");
      await hue.press("Shift+ArrowLeft");
      await expect(hue).not.toHaveAttribute("aria-valuenow", before!);
      await expect(accent).not.toHaveValue(selected);
      await page.keyboard.press("Escape");
      await expect(picker).toBeHidden();
      await page.getByRole("button", { name: pt.auto, exact: true }).click();
      await expect(accent).toHaveValue("#7FF7CD");
      await accent.fill("rgb(255, 17, 34)");
      await accent.press("Enter");
      await expect(accent).toHaveValue("#FF1122");
      await expect(page.locator('[data-slot="progress-indicator"]')).toHaveCSS(
        "background-color",
        "rgb(255, 17, 34)",
      );
      await page.getByRole("button", { name: "Salvar alterações" }).click();

      const updated = dashboardData();
      const card = updated.personal.card;
      card.accent = "#ff1122";
      card.theme = "lagoon";
      const request = { ...card };
      card.revision++;
      await replyTo(request, updated);
      await expect(page.getByRole("status")).toHaveText(pt.saved);
      await openSection(pt.profile);
      await expect(page.locator('[data-slot="progress-indicator"]')).toHaveCSS(
        "background-color",
        "rgb(255, 17, 34)",
      );
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    const navigation = page.getByRole("navigation", { name: pt.menu });
    await expect(navigation).toBeVisible();
    await navigation.getByRole("button", { name: pt.reception }).click();
    await expect(page.getByRole("menuitem", { name: pt.welcome })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+b");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("navigation", { name: pt.menu })).toBeVisible();
    await page.keyboard.press("Control+k");
    const search = page.getByRole("dialog", { name: pt.findAll });
    await search.getByRole("combobox").fill("welcome");
    await expect(
      search.getByRole("option", { name: pt.welcome, exact: true }).first(),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(search).toHaveCount(0);
    const theme = page.getByRole("button", { name: pt.nightMode });
    await theme.click();
    await expect(theme).toHaveAttribute("aria-pressed", "true");
    await theme.click();
    const sidebar = await new AxeBuilder({ page })
      .include('[data-slot="sidebar"]')
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(sidebar.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
    const mediaId = randomUUID();
    const answerMedia = async (operation: string, result: object) => {
      await expect
        .poll(
          async () =>
            (await pool.query("SELECT id FROM bridge.requests WHERE response IS NULL")).rowCount,
        )
        .toBe(1);
      const { rows } = await pool.query<{ id: string; action: unknown }>(
        "SELECT id,action FROM bridge.requests WHERE response IS NULL",
      );
      const job = rows[0]!;
      const { request, recipient } = mediaEnvelope.parse(job.action);
      expect(request).toMatchObject({
        operation,
        purpose: "welcome",
        revision: operation === "preview" ? 2 : 1,
      });
      if (request.operation === "status") expect(request.id).toBe(mediaId);
      const spki =
        "-----BEGIN PUBLIC KEY-----\n" +
        Buffer.from(recipient, "base64url").toString("base64") +
        "\n-----END PUBLIC KEY-----";
      const sealed = await new CompactEncrypt(Buffer.from(JSON.stringify(result)))
        .setProtectedHeader({ alg: "ECDH-ES", enc: "A256GCM" })
        .encrypt(await importSPKI(spki, "ECDH-ES"));
      await pool.query("UPDATE bridge.requests SET response=$1 WHERE id=$2", [
        { ok: true, sealed },
        job.id,
      ]);
    };
    let sent = 0;
    let redirected = 0;
    await page.route("https://redirect.invalid/**", async (route) => {
      redirected++;
      await route.abort();
    });
    let redirect = true;
    await page.route("https://blob.squarecloud.app/**", async (route) => {
      if (route.request().method() === "POST") {
        if (redirect) {
          await route.fulfill({
            status: 307,
            headers: {
              "access-control-allow-origin": origin,
              location: "https://redirect.invalid/object",
            },
          });
          return;
        }
        sent++;
        expect(route.request().headers().authorization).toBe("one-use");
        expect(route.request().headers().cookie).toBeUndefined();
        expect(route.request().headers().referer).toBeUndefined();
        expect(route.request().headers()["content-type"]).toContain("multipart/form-data");
      }
      await route.fulfill({
        status: 200,
        headers: {
          "access-control-allow-origin": origin,
          "access-control-allow-methods": "POST",
          "access-control-allow-headers": "Authorization",
        },
        json: { status: "success" },
      });
    });
    const reception = page.getByRole("button", { name: pt.reception, exact: true });
    await expect(reception).toBeVisible();
    if ((await reception.getAttribute("aria-expanded")) === "false") await reception.click();
    await page.getByRole("button", { name: pt.welcome, exact: true }).click();
    await page.getByLabel(pt.image).setInputFiles("public/vale.webp");
    await expect(page.getByRole("img", { name: pt.preview })).toHaveAttribute("src", /^blob:/);
    await page.getByRole("button", { name: pt.save }).click();
    await test.step("Reject a 307 without forwarding file or token", async () => {
      await answerMedia("upload", { id: randomUUID(), token: "redirect-only" });
      await expect(page.getByRole("status")).toHaveText(pt.unavailable);
      expect(redirected).toBe(0);
      expect(sent).toBe(0);
      redirect = false;
      await page.getByRole("button", { name: pt.save }).click();
    });
    await answerMedia("upload", { id: mediaId, token: "one-use" });
    await answerMedia("status", { ready: true });
    expect(sent).toBe(1);
    const data = dashboardData();

    data.media = { welcome: true };
    const action = { ...data.admin!.settings.welcome, image: mediaId };
    data.admin!.settings.welcome.revision = 2;
    await replyTo(action, data);
    const preview = page.waitForResponse(
      (r) => r.url().includes("/api/media/") && r.request().method() === "GET",
    );
    const original = readFileSync("public/vale.webp");
    await answerMedia("preview", {
      url: "https://files.squarecloud.dev/ci-preview",
      mime: "image/webp",
      size: original.length,
      sha256: createHash("sha256").update(original).digest("hex"),
    });
    const response = await preview;
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect((await response.body()).equals(original)).toBe(true);
    await expect
      .poll(() =>
        page
          .getByRole("img", { name: pt.preview })
          .evaluate((el: HTMLImageElement) => el.naturalWidth),
      )
      .toBeGreaterThan(0);
    await expect(page.getByRole("status")).toContainText(pt.saved);
    await measure("upload");
    expect(requests.slice(-4)).toEqual(["media", "media", "welcome", "media"]);
    const panel = page
      .getByRole("navigation", { name: pt.menu })
      .getByRole("button", { name: pt.panel, exact: true, expanded: false });
    if (await panel.count()) await panel.click();
    const stats = page
      .getByRole("navigation", { name: pt.menu })
      .getByRole("button", { name: pt.statistics, exact: true });
    await stats.click();
    await page.getByRole("button", { name: pt.refresh }).click();
    await respond(false);
    await expect(page.getByRole("alert").filter({ hasText: pt.denied })).toBeVisible();
    await page.getByRole("button", { name: pt.overview }).click();
    await expect(stats).toHaveCount(0);
    await selector.click();
    await page.getByRole("option", { name: "Invite only" }).click();
    await expect(page.locator("main a")).toHaveAttribute("href", /guild_id=323456789012345678/);
    await selector.click();
    await page.getByRole("option", { name: "Installed" }).click();
    await expect(page.locator("main h1")).toHaveText(pt.overview);
    await expect(page.locator("main [data-slot=chart] svg").first()).toBeVisible();
    await expect(page.getByRole("table", { name: pt.ranking })).toHaveCount(0);
    await measure("return");
    expect(requests.filter((kind) => kind === "read")).toHaveLength(2);
    const tab = await page.context().newPage();
    const url = "/pt-BR/dashboard/" + installed + "/welcome";
    await test.step("A second tab keeps its changes until the new version is reviewed", async () => {
      await pool.query("UPDATE bridge.heartbeat SET seen=now()");
      await tab.goto(url);
      await respond(true);
      await expect(tab.getByRole("heading", { level: 1 })).toHaveText(pt.welcome);
      await expect(tab).toHaveTitle(/Boas-vindas/);
      await tab.reload();
      await respond(true);
      await tab.locator("textarea").fill("Texto local");
      await page.getByRole("button", { name: pt.refresh }).click();
      await respond(true);
      const reception = page.getByRole("button", { name: pt.reception, exact: true });
      await expect(reception).toBeVisible();
      if ((await reception.getAttribute("aria-expanded")) === "false") await reception.click();
      await page.getByRole("button", { name: pt.welcome, exact: true }).click();
      const latest = dashboardData();
      const initial = latest.admin!.settings.welcome;
      const draft = { ...initial, text: "Texto remoto" };
      await page.locator("textarea").fill(draft.text);
      await page.getByRole("button", { name: pt.save }).click();
      latest.admin!.settings.welcome = { ...draft, revision: 2 };
      await replyTo(draft, latest);
      await expect(page.getByRole("status")).toHaveText(pt.saved);
      await tab.getByRole("button", { name: pt.refresh }).click();
      await replyTo({ kind: "read" }, latest);
      await expect(tab.locator("textarea")).toHaveValue("Texto local");
      await tab.getByRole("button", { name: pt.reviewChanges }).click();
      const dialog = tab.getByRole("alertdialog");
      await expect(dialog).toContainText(draft.text);
      await expect(dialog).toContainText("Texto local");
      await dialog.getByRole("button", { name: pt.reapplyDraft }).click();
      await tab.getByRole("button", { name: pt.save }).click();
      const reviewed = { ...draft, text: "Texto local", revision: 2 };
      latest.admin!.settings.welcome = { ...reviewed, revision: 3 };
      await replyTo(reviewed, latest);
      await expect(tab.getByRole("status")).toHaveText(pt.saved);
      const jobs = await pool.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM bridge.requests",
      );
      console.log("dashboard.twoTabs", jobs.rows[0]!.count);
      expect(jobs.rows[0]!.count).toBeLessThan(24);
    });
    await test.step("A pending operation survives reload and language changes without replay", async () => {
      const moderationURL = origin + "/pt-BR/dashboard/" + installed + "/moderation";
      const snapshot = dashboardData();
      const pending = {
        id: "123456789012345674",
        operationId: randomUUID(),
        status: "pending" as const,
        action: "timeout",
        actorId: snapshot.player.id,
        targetId: snapshot.ranking[0]!.id,
        createdAt: new Date().toISOString(),
      };
      snapshot.admin!.cases.unshift(pending);
      await tab.goto(moderationURL);
      await replyTo({ kind: "read" }, snapshot);
      await expect(tab.getByText(pt.operationPending)).toHaveCount(1);
      await tab.reload();
      await replyTo({ kind: "read" }, snapshot);
      await expect(tab.getByText(pt.operationPending)).toHaveCount(1);
      await tab.getByRole("button", { name: pt.checkOperation }).click();
      const resolved = { ...pending, status: "done" as const };
      snapshot.admin!.operation = resolved;
      snapshot.admin!.cases[0] = resolved;
      await replyTo({ kind: "read", operationId: pending.operationId }, snapshot);
      await expect(tab.getByText(pt.operationDone, { exact: true })).toHaveCount(1);
      await expect(tab.getByText(pt.operationPending)).toHaveCount(0);
      await tab.getByRole("button", { name: "PT · " + pt.language }).click();
      await tab.getByRole("menuitemradio", { name: "English" }).click();
      await expect(tab).toHaveURL(moderationURL.replace("pt-BR", "en-US"));
      await replyTo({ kind: "read" }, snapshot);
      await expect(tab.getByRole("heading", { level: 1 })).toHaveText("Moderation");
      await expect(tab).toHaveTitle(/Moderation/);
      await tab.goto(url);
      await replyTo({ kind: "read" }, snapshot);
      await expect(tab.locator("textarea")).toBeVisible();
      expect(
        (await pool.query("SELECT id FROM bridge.requests WHERE action->>'kind'='moderate'"))
          .rowCount,
      ).toBe(1);
    });
    await page.getByRole("button", { name: pt.accountMenu, exact: true }).click();
    await page.getByRole("menuitem", { name: pt.logout }).click();
    await expect(page).toHaveURL(origin + "/pt-BR");
    await expect(tab.getByRole("button", { name: pt.discordLogin })).toBeVisible();
    await expect(tab.locator("textarea")).toHaveCount(0);
    await tab.close();
    const after = await page.request.post("/api/dashboard/" + installed, {
      headers: { origin },
      data: { kind: "read" },
    });
    expect(after.status()).toBe(401);
    expect((await pool.query("SELECT id FROM web.session")).rowCount).toBe(0);
    await test.step("A second login, failed logout and history restoration cannot reveal the previous account", async () => {
      alternate = true;
      await pool.query("UPDATE bridge.heartbeat SET seen=now()");
      await page.goto("/pt-BR/dashboard");
      await page.getByRole("button", { name: pt.discordLogin }).click();
      const other = dashboardData();
      other.player.id = "734567890123456789";
      other.player.name = "Other test";
      delete other.admin;
      other.ranking = [];
      async function answer() {
        await expect
          .poll(async () => {
            const rows = await pool.query<{ actor: string; action: unknown }>(
              "UPDATE bridge.requests SET response=$1 WHERE response IS NULL RETURNING actor,action",
              [{ ok: true, data: other }],
            );
            return rows.rows;
          })
          .toEqual([{ actor: other.player.id, action: { kind: "read" } }]);
      }
      await answer();
      await test.step("Server search follows the menu border while the list scrolls", async () => {
        await selector.click();
        const search = page.getByPlaceholder(pt.searchServers);
        const picker = page.getByRole("dialog").filter({ has: search });
        await expect(search).toBeFocused();
        await expect(picker).toHaveCSS("overflow", "hidden");
        const border = await picker.evaluate((el) => getComputedStyle(el).borderTopColor);
        await expect(picker.locator('[data-slot="command-input-wrapper"]')).toHaveCSS(
          "border-bottom-color",
          border,
        );
        await expect(picker.locator('[data-slot="command-separator"]')).toHaveCSS(
          "background-color",
          border,
        );
        const list = picker.getByRole("listbox");
        await expect(picker.getByRole("option")).toHaveCount(8);
        expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
        await search.fill("Community 6");
        await expect(picker.getByRole("option")).toHaveCount(1);
        await expect(picker.getByRole("link", { name: pt.addServer })).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(picker).toBeHidden();
        await expect(selector).toBeFocused();
      });
      await page
        .getByRole("navigation", { name: pt.menu })
        .getByRole("button", { name: pt.openAccount })
        .click();
      await page.getByRole("button", { name: pt.profile, exact: true }).click();
      await expect(page.locator("main")).toContainText(other.player.name);
      await expect(page.getByRole("button", { name: pt.welcome, exact: true })).toHaveCount(0);
      await page.route(
        "**/api/auth/sign-out",
        (route) => route.fulfill({ status: 503, json: {} }),
        { times: 1 },
      );
      await page.getByRole("button", { name: pt.accountMenu, exact: true }).click();
      await page.getByRole("menuitem", { name: pt.logout }).click();
      await answer();
      await expect(page.locator("main")).toContainText(other.player.name);
      await expect(page.locator("main")).not.toContainText("Luna");
      await test.step("Reject stale account hints before queuing work", async () => {
        const headers = { origin, "X-Fernn-Actor": dashboardData().player.id };
        const before = (await pool.query("SELECT id FROM bridge.requests")).rowCount;
        for (const [path, body] of [
          ["dashboard", { kind: "language", locale: null }],
          ["media", { operation: "upload", purpose: "card", revision: 1 }],
        ] as const) {
          const reply = await page.request.post("/api/" + path + "/" + installed, {
            headers,
            data: body,
          });
          expect(reply.status()).toBe(401);
          expect(reply.headers()["cache-control"]).toContain("no-store");
        }
        expect((await pool.query("SELECT id FROM bridge.requests")).rowCount).toBe(before);
      });
      await test.step("Measure eight simultaneous private reads on the isolated bridge", async () => {
        const started = Date.now();
        const batch = Promise.all(
          Array.from({ length: 8 }, () =>
            page.request.post("/api/dashboard/" + installed, {
              headers: { origin },
              data: { kind: "read" },
            }),
          ),
        );
        await expect
          .poll(
            async () =>
              (
                await pool.query(
                  "SELECT id FROM bridge.requests WHERE response IS NULL AND actor=$1",
                  [other.player.id],
                )
              ).rowCount,
          )
          .toBe(8);
        const updated = await pool.query(
          "UPDATE bridge.requests SET response=$1 WHERE actor=$2 AND response IS NULL AND action->>'kind'='read'",
          [{ ok: true, data: other }, other.player.id],
        );
        expect(updated.rowCount).toBe(8);
        const responses = await batch;
        for (const response of responses) {
          expect(response.status()).toBe(200);
          expect(response.headers()["cache-control"]).toContain("no-store");
          expect(await response.json()).toEqual({ ok: true, data: other });
        }
        const elapsed = Date.now() - started;
        console.log("dashboard.concurrentReads", responses.length, elapsed);
        expect(elapsed).toBeLessThan(20000);
      });
      await page.getByRole("button", { name: pt.accountMenu, exact: true }).click();
      await page.getByRole("menuitem", { name: pt.logout }).click();
      await expect(page).toHaveURL(origin + "/pt-BR");
      await page.goBack();
      await expect(page.getByRole("button", { name: pt.discordLogin })).toBeVisible();
      await expect(page.getByTestId("dashboard-section")).toHaveCount(0);
      expect((await pool.query("SELECT id FROM web.session")).rowCount).toBe(0);
    });
  } finally {
    await pool.end();
  }
});
