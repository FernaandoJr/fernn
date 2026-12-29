import { test, expect } from "@playwright/test";
import pt from "../messages/pt-BR/common.json" with { type: "json" };
test("mobile navigation, keyboard access and Discord login", async ({ page }) => {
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

  await page.goto("/pt-BR");
  await page.getByRole("link", { name: pt.login }).click();
  await expect(page).toHaveURL(/pt-BR\/dashboard$/);
  await expect(page.getByRole("main").getByRole("button", { name: pt.discordLogin })).toBeVisible();
  await expect(page.getByTestId("dashboard-section")).toHaveCount(0);
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("contentinfo")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(pt.dashboardTitle);
  await expect(page.locator('a[href$="/demo"]')).toHaveCount(0);
});
