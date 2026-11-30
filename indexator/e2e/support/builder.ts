import { expect, type Page } from "@playwright/test";

import { visible } from "./helpers";

export type BuilderStep =
  | "Name your index"
  | "Add companies"
  | "Set the weights"
  | "Choose the rules"
  | "Preview and publish";

export async function expectStep(page: Page, heading: BuilderStep): Promise<void> {
  await expect(visible(page.getByRole("heading", { level: 1, name: heading }))).toBeVisible({
    timeout: 30_000,
  });
}

export function continueButton(page: Page) {
  return visible(page.getByRole("button", { name: "Continue", exact: true })).first();
}

export async function continueTo(page: Page, next: BuilderStep): Promise<void> {
  await continueButton(page).click();
  await expectStep(page, next);
}

/** Waits for the autosave indicator to report the draft as saved. */
export async function waitForSaved(page: Page): Promise<void> {
  await expect(
    visible(page.getByTestId("save-status").filter({ hasText: /^(Saved|Draft saved)/ })).first(),
  ).toBeVisible({ timeout: 30_000 });
}

/** Step 1: name and category (the only required fields). */
export async function fillNameStep(page: Page, name: string, category = "Technology") {
  await expectStep(page, "Name your index");
  await visible(page.getByLabel("Name", { exact: true })).fill(name);
  await visible(page.getByRole("combobox", { name: "Category" })).click();
  await page
    .getByRole("option", { name: new RegExp(`^${category}`) })
    .first()
    .click();
  await waitForSaved(page);
}

export function selectedCompanies(page: Page) {
  return visible(page.locator('ul[aria-label="Selected companies"] > li'));
}

/** Step 2: searches for `query` and adds the first addable result. */
export async function addCompany(page: Page, query: string): Promise<void> {
  const before = await selectedCompanies(page).count();
  const search = visible(page.getByRole("searchbox", { name: /Search companies/ })).first();
  await search.fill(query);
  const add = visible(
    page.locator("#company-results").getByRole("button", { name: /^Add / }),
  ).first();
  await expect(add).toBeVisible({ timeout: 15_000 });
  await add.click();
  await expect(selectedCompanies(page)).toHaveCount(before + 1);
}

export interface CreateIndexOptions {
  name: string;
  tickers: readonly string[];
  visibility: "public" | "private";
  slug?: string;
  category?: string;
}

/**
 * Builds an index through all five steps with equal weights and publishes it. Returns the
 * published path (`/i/<slug>`).
 */
export async function createIndex(page: Page, options: CreateIndexOptions): Promise<string> {
  await page.goto("/create");
  await fillNameStep(page, options.name, options.category);
  await continueTo(page, "Add companies");
  for (const ticker of options.tickers) await addCompany(page, ticker);
  await continueTo(page, "Set the weights");
  await continueTo(page, "Choose the rules");
  await continueTo(page, "Preview and publish");
  return publish(page, options.visibility, options.slug);
}

/** On the preview step: picks visibility and address, publishes, returns `/i/<slug>`. */
export async function publish(
  page: Page,
  visibility: "public" | "private",
  slug?: string,
): Promise<string> {
  const group = visible(page.getByRole("radiogroup", { name: "Who can see it" }));
  await group
    .getByRole("radio", { name: visibility === "public" ? /^Public/ : /^Private/ })
    .click();
  if (slug) {
    await visible(page.getByLabel(/Custom address/)).fill(slug);
    await expect(visible(page.getByLabel("Available"))).toBeVisible({ timeout: 15_000 });
  }
  await visible(
    page.getByRole("button", {
      name: visibility === "public" ? "Publish index" : "Publish privately",
    }),
  ).click();
  const link = visible(page.getByTestId("published-link"));
  await expect(link).toBeVisible({ timeout: 60_000 });
  const href = await link.getAttribute("href");
  if (!href) throw new Error("Published link has no href");
  if (slug) expect(href).toBe(`/i/${slug}`);
  return href;
}
