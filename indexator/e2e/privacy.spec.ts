import { expect, test, type Browser, type Page } from "@playwright/test";

import { newAccount, signInDemo, signUp, type TestAccount } from "./support/auth";
import { createIndex } from "./support/builder";
import { expectNotFound, fetchAsViewer, main, open, uniqueToken, visible } from "./support/helpers";

/**
 * A freshly published private index (and the demo account's private collection) must be
 * invisible to everyone but the owner, on every surface: always the same 404, never a 403.
 */
test.describe.configure({ mode: "serial" });

let owner: TestAccount;
let ownerPage: Page;
let name: string;
let slug: string;
let collectionPath: string;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  const context = await browser.newContext();
  ownerPage = await context.newPage();
  owner = await signUp(ownerPage, newAccount("owner"));
  const token = uniqueToken("");
  name = `Hidden Basket ${token}`;
  slug = `hidden-${token}`;
  await createIndex(ownerPage, {
    name,
    tickers: ["NVDA", "AAPL", "MSFT"],
    visibility: "private",
    slug,
  });
  collectionPath = await demoPrivateCollectionPath(browser);
});

test.afterAll(async () => {
  await ownerPage?.context().close();
});

/** Reads the path of the demo account's private "Reading list" collection as its owner. */
async function demoPrivateCollectionPath(browser: Browser): Promise<string> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInDemo(page, "/library?tab=collections");
  const card = visible(page.getByTestId("collection-card").filter({ hasText: "Reading list" }));
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card).toContainText("Private");
  const href = await card.locator('a[href^="/collections/"]').first().getAttribute("href");
  await context.close();
  if (!href) throw new Error("Reading list collection has no link");
  return href;
}

async function ogImagePath(page: Page, indexSlug: string): Promise<string> {
  const html = (await fetchAsViewer(page, "/i/ai-revolution")).text();
  const content = /property="og:image" content="([^"]+)"/.exec(html)?.[1];
  if (!content) throw new Error("No og:image on a public index");
  const url = new URL(content);
  return url.pathname.replace("/i/ai-revolution/", `/i/${indexSlug}/`);
}

test("the owner sees their private index with its private badge and exports", async () => {
  await open(ownerPage, `/i/${slug}`);
  await expect(visible(ownerPage.getByRole("heading", { level: 1, name }))).toBeVisible();
  await expect(visible(ownerPage.getByTestId("index-badges")).first()).toContainText("Private");
  await expect(visible(ownerPage.getByTestId("owner-panel"))).toHaveCount(1);

  const csv = await fetchAsViewer(ownerPage, `/api/indices/${slug}/csv?kind=values`);
  expect(csv.status).toBe(200);
  expect(csv.text()).toContain(name);

  // The owner's own search finds it.
  const api = await fetchAsViewer(ownerPage, `/api/search?q=${encodeURIComponent(name)}`);
  const json = JSON.parse(api.text()) as { indices: { slug: string }[] };
  expect(json.indices.map((hit) => hit.slug)).toContain(slug);
});

for (const viewer of ["guest", "second user"] as const) {
  test(`a ${viewer} gets the 404 for the private index on every surface`, async ({ page }) => {
    test.setTimeout(120_000);
    if (viewer === "second user") await signUp(page, newAccount("other"));

    // Detail page: the same soft 404 as a missing slug, and no trace of the name.
    await page.goto(`/i/${slug}`);
    await expectNotFound(page);
    await expect(page).not.toHaveTitle(new RegExp(name));
    expect(await page.content()).not.toContain(name);
    await page.goto(`/i/${slug}/edit`);
    if (viewer === "guest") await expect(page).toHaveURL(/\/sign-in\?next=/);
    else await expectNotFound(page);

    // Share image: the generic card, byte for byte the one a missing slug gets.
    const ogPrivate = await fetchAsViewer(page, await ogImagePath(page, slug));
    expect(ogPrivate.status).toBe(200);
    expect(ogPrivate.contentType).toBe("image/png");
    const missing = `missing-${uniqueToken("")}`;
    const ogMissing = await fetchAsViewer(page, await ogImagePath(page, missing));
    expect(Buffer.compare(ogPrivate.body, ogMissing.body)).toBe(0);
    const ogPublic = await fetchAsViewer(page, await ogImagePath(page, "ai-revolution"));
    expect(Buffer.compare(ogPrivate.body, ogPublic.body)).not.toBe(0);

    // CSV exports.
    for (const kind of ["values", "constituents"]) {
      const csv = await fetchAsViewer(page, `/api/indices/${slug}/csv?kind=${kind}`);
      expect(csv.status, `CSV ${kind}`).toBe(404);
    }

    // Search page and search API. The query is the name without its unique token, so the
    // page never echoes the full name back; the owner's own search finds it (test above).
    const query = encodeURIComponent("Hidden Basket");
    await open(page, `/search?q=${query}`);
    await expect(main(page)).not.toContainText(name);
    await expect(page.locator(`a[href="/i/${slug}"]`)).toHaveCount(0);
    for (const q of [query, encodeURIComponent(name)]) {
      const api = await fetchAsViewer(page, `/api/search?q=${q}`);
      expect(api.status).toBe(200);
      expect(api.text()).not.toContain(slug);
    }

    // Explore lists.
    for (const path of [
      `/explore/all?q=${query}`,
      "/explore/all?sort=recent",
      "/explore/technology",
      "/explore",
    ]) {
      await open(page, path);
      await expect(page.locator(`a[href="/i/${slug}"]`), path).toHaveCount(0);
      await expect(main(page), path).not.toContainText(name);
    }

    // The owner's public profile lists nothing private.
    await open(page, `/u/${owner.username}`);
    await expect(visible(page.getByRole("heading", { level: 1 }))).toContainText(owner.displayName);
    await expect(page.locator(`a[href="/i/${slug}"]`)).toHaveCount(0);
    await expect(main(page)).not.toContainText(name);

    // Compare drops it without saying whether it exists.
    await open(page, `/compare?i=ai-revolution,${slug}`);
    await expect(visible(page.getByText(/is not available, so it was left out/))).toBeVisible();
    await expect(main(page)).not.toContainText(name);

    // The demo account's private collection.
    await page.goto(collectionPath);
    await expectNotFound(page);
    await expect(main(page)).not.toContainText("Reading list");
  });
}
