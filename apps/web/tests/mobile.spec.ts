import { test, expect } from "@playwright/test";
import pt from "../messages/pt-BR/common.json" with { type: "json" };
test("mobile layout and demo are isolated", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const mutations: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") mutations.push(r.url());
  });
  await page.goto("/pt-BR");
  await page.getByRole("link", { name: "Conhecer o painel" }).click();
  await expect(page.getByTestId("dashboard-section")).toBeVisible();
  for (const button of await page.locator("aside button").all()) {
    await button.click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );
  }
  await page.getByRole("button", { name: "Boas-vindas" }).click();
  const image = page.getByLabel(pt.image);
  await image.setInputFiles({
    name: "invalid.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(511),
  });
  await expect(page.getByText(pt.invalidImage)).toBeVisible();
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
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("status")).toHaveText("Simulado nesta página");
  await page.getByRole("button", { name: "Cargos por reação" }).click();
  await page.getByRole("combobox", { name: "Origem da mensagem" }).click();
  await page.getByRole("option", { name: "Mensagem existente" }).click();
  await expect(page.getByLabel("ID da mensagem existente")).toBeVisible();
  await expect(page.getByLabel("Título da nova mensagem")).toHaveCount(0);
  expect(mutations).toEqual([]);
});

test("shadcn keyboard navigation and moderation review", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/pt-BR");
  const menu = page.getByRole("button", { name: "Menu" });
  await menu.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await page.getByRole("button", { name: "Idioma" }).click();
  await page.getByRole("menuitemradio", { name: "English" }).click();
  await expect(page).toHaveURL(/en-US$/);
  await page.goto("/pt-BR/demo");
  await page.getByRole("button", { name: "Moderação", exact: true }).click();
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
  await expect(page.getByRole("status")).toHaveText("Simulado nesta página");
});

test("profile preview persists the selected theme within the demo", async ({ page }) => {
  await page.goto("/pt-BR/demo");
  await page.getByRole("button", { name: "Cartão de rank" }).click();
  await page.getByRole("combobox", { name: "Tema" }).click();
  await page.getByRole("option", { name: "Lagoa" }).click();
  await page.getByLabel("Cor de destaque").fill("#ff1122");
  await expect(page.locator('[data-slot="progress-indicator"]')).toHaveCSS(
    "background-color",
    "rgb(255, 17, 34)",
  );
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await page.getByRole("button", { name: "Meu perfil" }).click();
  await expect(page.locator('[data-slot="progress-indicator"]')).toHaveCSS(
    "background-color",
    "rgb(255, 17, 34)",
  );
});

test("reserve space for the dashboard chart on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 840 });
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
  await page.goto("/pt-BR/demo", { waitUntil: "networkidle" });
  await expect(page.locator('[data-slot="chart"] svg').first()).toBeVisible();
  const cls = await page.evaluate(() =>
    (window as Window & typeof globalThis & { shifts: number[] }).shifts.reduce((a, b) => a + b, 0),
  );
  expect(cls).toBeLessThan(0.1);
});
