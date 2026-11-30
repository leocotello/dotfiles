import { expect, test, type Page } from "@playwright/test";

import { isMobile, main, open, parseFormatted, visible } from "./support/helpers";

async function resultCount(page: Page): Promise<number> {
  const status = visible(page.locator("main p[aria-live=polite]"))
    .filter({ hasText: /ind/ })
    .first();
  await expect(status).toHaveText(/\d+ ind/);
  return parseFormatted(await status.innerText());
}

async function waitForResults(page: Page) {
  await expect(visible(page.getByText("Updating…"))).toHaveCount(0);
}

function palette(page: Page) {
  return page.locator("[data-slot=command-palette]");
}

async function openPalette(page: Page) {
  if (isMobile(test.info())) {
    await visible(page.locator('header a[aria-label="Search"]')).first().click();
  } else {
    await page.keyboard.press("ControlOrMeta+k");
  }
  await expect(palette(page)).toBeVisible();
}

test("explore shows every section, and the period control is kept in the URL", async ({ page }) => {
  await open(page, "/explore");
  for (const title of [
    "Trending",
    "Editor's picks",
    "Top performing",
    "Most followed",
    "Recently created",
    "Browse by category",
  ]) {
    await expect(
      visible(page.getByRole("heading", { name: title, exact: true })).first(),
    ).toBeVisible();
  }
  const trending = visible(page.getByRole("region", { name: "Trending" })).first();
  expect(await trending.locator("a[href^='/i/']").count()).toBeGreaterThanOrEqual(3);
  const categories = visible(page.getByRole("region", { name: "Browse by category" })).first();
  expect(await categories.locator("a[href^='/explore/']").count()).toBeGreaterThanOrEqual(13);

  const top = visible(page.getByRole("region", { name: "Top performing" })).first();
  await expect(top.locator("[data-period]")).toHaveAttribute("data-period", "1Y");
  await top
    .getByRole("link", { name: /1 month/i })
    .first()
    .click();
  await page.waitForURL(/period=1M/);
  const topAfter = visible(page.getByRole("region", { name: "Top performing" })).first();
  await expect(topAfter.locator("[data-period]")).toHaveAttribute("data-period", "1M");
  await expect(topAfter.getByRole("link", { name: /1 month/i }).first()).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(await topAfter.locator("a[href^='/i/']").count()).toBeGreaterThan(0);
  await page.goBack();
  await expect(page).not.toHaveURL(/period=/);
});

test("filters round-trip through the URL on the full list", async ({ page }) => {
  await open(page, "/explore/all");
  const all = await resultCount(page);
  expect(all).toBeGreaterThanOrEqual(10);

  if (isMobile(test.info())) {
    await visible(page.getByRole("button", { name: /^Filters/ }))
      .first()
      .click();
    const sheet = visible(page.getByRole("dialog")).first();
    await sheet.getByRole("button", { name: "Technology", exact: true }).click();
    await sheet.getByRole("button", { name: "Show results" }).click();
    await page.waitForURL(/category=technology/);
    await expect(visible(page.getByRole("button", { name: "Filters, 1 applied" }))).toBeVisible();
  } else {
    const rail = page.getByRole("complementary", { name: "Filters" });
    await rail.getByRole("button", { name: "Technology", exact: true }).click();
    await page.waitForURL(/category=technology/);
  }
  await waitForResults(page);
  const filtered = await resultCount(page);
  expect(filtered).toBeLessThan(all);
  await expect(visible(page.locator("[data-filter]"))).toHaveCount(1);

  // The URL alone restores the filter.
  const filteredUrl = page.url();
  await page.reload();
  await page.waitForLoadState("networkidle");
  expect(await resultCount(page)).toBe(filtered);
  await expect(visible(page.locator("[data-filter]"))).toHaveCount(1);

  // Removing the chip clears it; Back brings it back.
  await visible(page.getByRole("button", { name: /^Remove filter: Technology/ }))
    .first()
    .click();
  await page.waitForURL((url) => !url.search.includes("category="));
  await waitForResults(page);
  expect(await resultCount(page)).toBe(all);
  await page.goBack();
  await expect(page).toHaveURL(filteredUrl);
  await expect.poll(() => resultCount(page)).toBe(filtered);
  await expect(visible(page.locator("[data-filter]"))).toHaveCount(1);
});

test("a category page lists its indices", async ({ page }) => {
  await open(page, "/explore/artificial-intelligence");
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(visible(page.getByRole("heading", { level: 1 }))).toContainText(
    "Artificial Intelligence",
  );
  await expect(visible(main(page).locator("a[href='/i/ai-revolution']")).first()).toBeVisible();
});

test("universal search groups indices, companies and creators", async ({ page }) => {
  await open(page, "/search?q=space");
  await expect(visible(page.getByRole("heading", { name: "Indices", exact: true }))).toBeVisible();
  await expect(
    visible(page.getByRole("heading", { name: "Companies", exact: true })),
  ).toBeVisible();
  await expect(visible(main(page).locator("a[href='/i/space-economy']")).first()).toBeVisible();
  expect(await visible(main(page).locator("mark")).count()).toBeGreaterThan(0);

  await visible(page.getByRole("link", { name: "Companies", exact: true }))
    .first()
    .click();
  await page.waitForURL(/scope=companies/);
  await expect(visible(page.getByRole("heading", { name: "Indices", exact: true }))).toHaveCount(0);

  await open(page, "/search?q=marina");
  await expect(visible(page.getByRole("heading", { name: "Creators", exact: true }))).toBeVisible();
  await expect(visible(main(page).locator("a[href='/u/marina_alves']")).first()).toBeVisible();

  await open(page, "/search?q=zzqqxxnothing");
  await expect(visible(page.getByText("Nothing found for “zzqqxxnothing”"))).toBeVisible();
});

test("the command palette finds companies, indices and creators", async ({ page }) => {
  await open(page, "/explore");
  await openPalette(page);
  const input = palette(page).locator("input");

  await input.fill("nvid");
  await expect(
    palette(page).locator("[cmdk-group]", { hasText: "Companies" }).getByText("NVIDIA").first(),
  ).toBeVisible();

  await input.fill("marina");
  await expect(
    palette(page)
      .locator("[cmdk-group]", { hasText: "Creators" })
      .getByText("Marina Alves")
      .first(),
  ).toBeVisible();

  await input.fill("global energy");
  const item = palette(page).locator("[cmdk-item]", { hasText: "Global Energy Index" }).first();
  await expect(item).toBeVisible();
  await item.click();
  await page.waitForURL(/\/i\/global-energy/);
  await expect(visible(page.getByRole("heading", { level: 1 }))).toContainText("Global Energy");

  if (!isMobile(test.info())) {
    // Escape closes and gives focus back to the trigger.
    await visible(page.locator("[data-slot=search-trigger]")).first().click();
    await expect(palette(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(palette(page)).toHaveCount(0);
    await expect(page.locator(":focus")).toHaveAttribute("data-slot", "search-trigger");
  }
});

test("a company page shows facts, demo-labelled prices and its indices", async ({ page }) => {
  await open(page, "/stocks/NVDA.XNAS");
  await expect(
    visible(page.getByRole("heading", { level: 1, name: "NVIDIA Corporation" })),
  ).toBeVisible();
  await expect(visible(page.getByText("Facts on file")).first()).toBeVisible();
  await expect(visible(page.getByText("Last close")).first()).toBeVisible();
  await expect(
    visible(main(page).getByRole("button", { name: /demo data/i })).first(),
  ).toBeVisible();
  await expect(
    visible(page.locator('[aria-roledescription="interactive chart"]')).first(),
  ).toBeVisible();
  await expect(visible(main(page).getByText("The AI Revolution Index")).first()).toBeVisible();
  await expect(
    visible(main(page).getByRole("link", { name: /Start an index/ })).first(),
  ).toHaveAttribute("href", "/create?add=NVDA.XNAS");

  await visible(page.getByRole("radio", { name: "5 years" }))
    .first()
    .click();
  await expect(visible(page.getByRole("radio", { name: "5 years" })).first()).toHaveAttribute(
    "aria-checked",
    "true",
  );
});
