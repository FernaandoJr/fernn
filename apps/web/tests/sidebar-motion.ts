import { expect, type Page } from "@playwright/test";
import { writeFileSync } from "node:fs";

export async function auditSidebarMotion(page: Page, name: string, reception: string) {
  const toggle = page.locator('header [data-sidebar="trigger"]');
  const group = page
    .locator("[data-slot=sidebar-content]")
    .getByRole("button", { name: reception, exact: true });
  await group.click();
  await expect(group).toHaveAttribute("aria-expanded", "true");
  await page.mouse.move(550, 12);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // Sample the browser's CSS transitions at fixed times, independent of CI rendering speed.
  const result = await page.evaluate(async () => {
    const get = (selector: string) => document.querySelector<HTMLElement>(selector)!;
    const box = (selector: string) => get(selector).getBoundingClientRect();
    const button = get('header [data-sidebar="trigger"]');
    const sidebar = get('[data-slot="sidebar"]');
    const controls = '[data-slot="sidebar-container"]';
    function sample() {
      const edge = box("main").x;
      const search = box("[aria-keyshortcuts]");
      const invite = box("[data-slot=sidebar-footer] a");
      const caption = get("[data-slot=invite-caption]");
      const text = caption.firstElementChild!.getBoundingClientRect();
      const shortcut = get("[aria-keyshortcuts] kbd");
      const inviteVisible = Number(getComputedStyle(caption).opacity) > 0.05;
      const shortcutVisible = Number(getComputedStyle(shortcut.parentElement!).opacity) > 0.05;
      const plus = box("[data-slot=sidebar-footer] svg");
      return {
        edge,
        plus: plus.x,
        guide: box(controls + ' a[href$="/guides"] svg').y,
        serverIcon: box(controls + " [data-slot=sidebar-header] [data-slot=avatar]").width,
        overlap: Math.max(
          0,
          search.right - edge,
          invite.right - edge,
          shortcutVisible ? shortcut.getBoundingClientRect().right - search.right : 0,
          inviteVisible ? text.right - invite.right : 0,
          inviteVisible ? text.right - box("[data-slot=sidebar-footer] a > span").right : 0,
          invite.left - plus.x,
          plus.right - invite.right,
        ),
        overflow:
          document.documentElement.scrollWidth > innerWidth ||
          get("[data-slot=sidebar-footer] a").scrollWidth > invite.width + 1,
      };
    }
    async function begin() {
      button.click();
      await Promise.resolve();
      return sidebar.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition);
    }
    async function trace() {
      const frames = [sample()];
      const list = await begin();
      const locked = getComputedStyle(get(controls)).pointerEvents === "none";
      for (const a of list) a.pause();
      for (let n = 0; n <= 15; n++) {
        for (const a of list) a.currentTime = (n * 1000) / 60;
        frames.push(sample());
      }
      for (const a of list) a.finish();
      await new Promise(requestAnimationFrame);
      return { frames, locked };
    }
    const close = await trace(),
      open = await trace();
    const midway = await begin();
    for (const a of midway) a.currentTime = 100;
    const reverseAt = sample();
    const reverse = await begin();
    const resume = sample();
    await Promise.allSettled(reverse.map((a) => a.finished));
    return { close, open, reverseAt, resume, final: sample() };
  });
  writeFileSync("test-results/audit/motion-" + name + ".json", JSON.stringify(result, null, 2));
  for (const [direction, trace] of [
    [-1, result.close],
    [1, result.open],
  ] as const) {
    const { frames } = trace;
    expect(trace.locked).toBe(true);
    expect(frames[0]!.edge).toBe(direction === 1 ? 72 : 256);
    expect(frames.at(-1)!.edge).toBe(direction === 1 ? 256 : 72);
    expect(Math.abs(frames[0]!.guide - frames.at(-1)!.guide)).toBeGreaterThan(200);
    for (const [i, frame] of frames.entries()) {
      expect(frame.overflow).toBe(false);
      expect(frame.serverIcon).toBe(32);
      expect(frame.overlap, name + " frame " + i).toBeLessThanOrEqual(1);
      const prev = frames[Math.max(0, i - 1)]!;
      for (const key of ["edge", "guide", "plus"] as const) {
        const step = direction * (frame[key] - prev[key]);
        expect(step).toBeGreaterThanOrEqual(-0.5);
        expect(step).toBeLessThan(60);
      }
    }
  }
  expect(result.reverseAt.edge).toBeGreaterThan(72);
  expect(result.reverseAt.edge).toBeLessThan(256);
  expect(Math.abs(result.resume.edge - result.reverseAt.edge)).toBeLessThan(2);
  expect(result.final.edge).toBe(256);
  await expect(group).toHaveAttribute("aria-expanded", "true");
  await expect(group).toHaveCSS("pointer-events", "auto");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await group.focus();
  await page.keyboard.press("Control+b");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  const search = page.locator("button[aria-keyshortcuts]").first();
  await expect(search).toHaveCSS("width", "32px");
  await expect(search).toHaveCSS("height", "32px");
  expect(
    await page.locator("[data-slot=sidebar-gap]").evaluate((el) => el.getAnimations().length),
  ).toBe(0);
  await page.keyboard.press("Control+b");
  await expect(group).toHaveAttribute("aria-expanded", "true");
  await group.click();
}
