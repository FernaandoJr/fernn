import { test, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
for (const [locale, label] of [
  ["pt-BR", "Seu servidor"],
  ["en-US", "Your server"],
  ["es-ES", "Tu servidor"],
] as const) {
  test(locale + " navigation and catalog", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const privateCalls: string[] = [];
    page.on("request", (req) => {
      if (/^\/api\/(?:dashboard|identity|media|auth)/.test(new URL(req.url()).pathname))
        privateCalls.push(req.method());
    });
    const response = await page.goto("/" + locale);
    expect(response?.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(label);
    await expect(page.getByRole("banner").locator('a[href$="/dashboard"]')).toHaveAttribute(
      "href",
      "/" + locale + "/dashboard",
    );
    await expect(page.locator('a[href$="/demo"]')).toHaveCount(0);
    expect((await page.request.get("/" + locale + "/demo")).status()).toBe(404);
    await page.getByRole("tab").nth(2).click();
    await expect(page.getByRole("tab").nth(2)).toHaveAttribute("aria-selected", "true");
    await page.locator("nav a").nth(1).click();
    await expect(page.locator('[data-slot="input-group"]')).toContainText("33");
    await page.getByRole("textbox").fill("/ping");
    await expect(page.getByRole("listitem").locator("b")).toHaveCount(1);
    await page.getByRole("textbox").fill("xyzzy");
    await expect(page.getByRole("listitem").locator("b")).toHaveCount(0);
    for (const route of ["guides", "changes", "privacy", "status", "dashboard"]) {
      const response = await page.goto("/" + locale + "/" + route);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      if (route === "status") {
        const services = page.getByRole("main").getByRole("listitem");
        await expect(services).toHaveCount(3);
        await expect(services.locator('svg[aria-hidden="true"]')).toHaveCount(3);
      }
      await expect(page.locator('[data-slot="sidebar"]')).toHaveCount(0);
      await expect(page.getByRole("contentinfo")).toHaveCount(route === "dashboard" ? 0 : 1);
    }
    await page.getByRole("main").getByRole("link", { name: "Fernn", exact: true }).click();
    await expect(page).toHaveURL(new RegExp("/" + locale + "$"));
    expect(privateCalls).toEqual([]);
    expect(errors).toEqual([]);
  });
}
test("Fernn uses the same image in navigation, welcome preview, footer and tab", async ({
  page,
}) => {
  await page.goto("/pt-BR");
  const icon = page.locator('link[rel="icon"]');
  await expect(icon).toHaveAttribute("href", "/fernn.webp");
  await page.getByRole("tab", { name: "Boas-vindas" }).click();
  for (const region of ["banner", "tabpanel", "contentinfo"] as const) {
    const image = page.getByRole(region).locator('img[alt=""]');
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute("src", "/fernn.webp");
    await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(370);
  }
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Fernn", exact: true }),
  ).toHaveAttribute("href", "/pt-BR");
});
test("accessibility and page weight", async ({ page }) => {
  for (const route of ["/pt-BR", "/pt-BR/dashboard", "/pt-BR/commands", "/pt-BR/status"]) {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect
      .soft(result.violations.map((v) => [v.id, v.nodes.slice(0, 2).map((n) => n.target)]))
      .toEqual([]);
    const bytes = await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .reduce((n, e) => n + (e as PerformanceResourceTiming).transferSize, 0),
    );
    console.log(route, bytes);
    expect(bytes).toBeLessThan(1600000);
  }
});
