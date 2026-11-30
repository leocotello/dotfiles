import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { demoContext } from "./support/auth";
import { isMobile, open, visible } from "./support/helpers";
import { DEMO_ROUTES, GUEST_ROUTES } from "./support/routes";

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  return results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.slice(0, 5).map((node) => node.target.join(" ")),
    }));
}

test("axe: no serious or critical WCAG 2 A/AA violations on the main routes (guest)", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const report: Record<string, unknown> = {};
  for (const route of GUEST_ROUTES) {
    await open(page, route);
    const violations = await seriousViolations(page);
    if (violations.length) report[route] = violations;
  }
  expect(report).toEqual({});
});

test("axe: no serious or critical WCAG 2 A/AA violations on the main routes (demo account)", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const context = await demoContext(browser);
  const page = await context.newPage();
  const report: Record<string, unknown> = {};
  for (const route of DEMO_ROUTES) {
    await open(page, route);
    const violations = await seriousViolations(page);
    if (violations.length) report[route] = violations;
  }
  await context.close();
  expect(report).toEqual({});
});

/**
 * Presses Tab until the focused element matches `selector` (and, when given, has `name` as its
 * text or aria-label) and is rendered. Fails after `limit` presses.
 */
async function tabUntil(page: Page, selector: string, name?: string, limit = 80): Promise<void> {
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press("Tab");
    const reached = await page.evaluate(
      ([css, label]) => {
        const element = document.activeElement as HTMLElement | null;
        if (!element || !element.matches(css) || element.offsetParent === null) return false;
        if (!label) return true;
        return (
          element.textContent?.trim() === label || element.getAttribute("aria-label") === label
        );
      },
      [selector, name ?? ""] as const,
    );
    if (reached) return;
  }
  throw new Error(`Focus never reached ${selector} ${name ?? ""} after ${limit} tabs`);
}

async function blur(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

test("keyboard only: skip link, primary navigation, search palette and a dialog's focus trap", async ({
  page,
}) => {
  await open(page, "/i/ai-revolution");

  // 1. The first Tab stop is the skip link; Enter moves focus to <main>, and the next Tab
  //    lands inside the page content rather than back in the navigation.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main#main")).toBeFocused();
  await page.keyboard.press("Tab");
  expect(
    await page.evaluate(() =>
      document.querySelector("main#main")?.contains(document.activeElement),
    ),
  ).toBe(true);

  // 2. From the top of a fresh page, the primary navigation is reachable and works with Enter.
  await open(page, "/i/ai-revolution");
  await tabUntil(page, 'nav[aria-label="Primary"] a[href="/explore"]', undefined, 200);
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/explore$/);
  await expect(visible(page.getByRole("heading", { level: 1 }))).toBeVisible();

  // 3. The search palette opens from the keyboard, takes focus, and Escape closes it.
  if (isMobile(test.info())) {
    await tabUntil(page, 'header a[aria-label="Search"]');
    await page.keyboard.press("Enter");
  } else {
    await page.keyboard.press("ControlOrMeta+k");
  }
  const palette = page.locator("[data-slot=command-palette]");
  await expect(palette).toBeVisible();
  await expect(palette.locator("input")).toBeFocused();
  await page.keyboard.type("robotics");
  await expect(
    palette.locator("[cmdk-item]", { hasText: "The Robotics Index" }).first(),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(palette).toHaveCount(0);

  // 4. A modal dialog traps focus and gives it back on close.
  await open(page, "/i/ai-revolution");
  await blur(page);
  await tabUntil(page, "button", "Share", 400);
  await page.evaluate(() => document.activeElement?.setAttribute("data-e2e-trigger", ""));
  const trigger = page.locator("[data-e2e-trigger]");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Share this index" });
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 15; i += 1) {
    await page.keyboard.press("Tab");
    expect(
      await dialog.evaluate((node) => node.contains(document.activeElement)),
      `focus left the dialog after ${i + 1} tabs`,
    ).toBe(true);
  }
  for (let i = 0; i < 5; i += 1) {
    await page.keyboard.press("Shift+Tab");
    expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});
