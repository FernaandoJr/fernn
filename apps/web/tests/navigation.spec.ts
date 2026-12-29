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
    const response = await page.goto("/" + locale);
    expect(response?.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(label);
    await page.getByRole("tab").nth(2).click();
    await expect(page.getByRole("tab").nth(2)).toHaveAttribute("aria-selected", "true");
    await page.locator("nav a").nth(1).click();
    await expect(page.locator('[data-slot="input-group"]')).toContainText("33");
    await page.getByRole("textbox").fill("/ping");
    await expect(page.getByRole("listitem").locator("b")).toHaveCount(1);
    await page.getByRole("textbox").fill("xyzzy");
    await expect(page.getByRole("listitem").locator("b")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
test("accessibility and page weight", async ({ page }) => {
  for (const route of ["/pt-BR", "/pt-BR/demo", "/pt-BR/commands"]) {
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
