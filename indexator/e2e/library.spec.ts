import { expect, test, type Page } from "@playwright/test";

import { newAccount, signUp } from "./support/auth";
import { createIndex, fillNameStep } from "./support/builder";
import {
  expectNotFound,
  isMobile,
  main,
  open,
  uniqueToken,
  visible,
  withServerAction,
} from "./support/helpers";
import { followIndex, indexActions, saveIndex } from "./support/index-page";

/** One fresh account fills every shelf of its library, then works with collections and compare. */
test.describe.configure({ mode: "serial" });

let page: Page;
const token = uniqueToken("");
const names = {
  public: `Library Public ${token}`,
  private: `Library Private ${token}`,
  draft: `Library Draft ${token}`,
};
const FOLLOWED = { slug: "robotics", name: "The Robotics Index" };
const SAVED = { slug: "space-economy", name: "Space Economy Index" };

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  page = await (await browser.newContext()).newPage();
  await signUp(page, newAccount("lib"));
  await createIndex(page, { name: names.public, tickers: ["NVDA", "AAPL"], visibility: "public" });
  await createIndex(page, {
    name: names.private,
    tickers: ["MSFT", "AMZN"],
    visibility: "private",
  });
  await page.goto("/create");
  await fillNameStep(page, names.draft);
  await open(page, `/i/${FOLLOWED.slug}`);
  await followIndex(page);
  await open(page, `/i/${SAVED.slug}`);
  await saveIndex(page);
  await page.keyboard.press("Escape");
});

test.afterAll(async () => {
  await page?.context().close();
});

function items() {
  return visible(page.getByTestId("library-item"));
}

test("each library tab shows exactly the right items", async () => {
  await open(page, "/library");
  await expect(visible(page.getByRole("heading", { level: 1, name: "My indices" }))).toBeVisible();
  const tabs = visible(page.getByRole("navigation", { name: "Library sections" }));

  const expected: [string, string, RegExp | null][] = [
    ["Created", names.public, null],
    ["Private", names.private, /Make public/],
    ["Drafts", names.draft, /Continue editing/],
    ["Following", FOLLOWED.name, null],
    ["Saved", SAVED.name, null],
  ];
  for (const [tab, name, action] of expected) {
    await tabs.getByRole("link", { name: new RegExp(`^${tab}`) }).click();
    if (tab !== "Created") await page.waitForURL(new RegExp(`tab=${tab.toLowerCase()}`));
    await expect(items(), tab).toHaveCount(1);
    await expect(items().first(), tab).toContainText(name);
    if (action) await expect(items().first().getByText(action).first()).toBeVisible();
  }
  // The Following tab adds the combined summary, with its "not a portfolio" note.
  await page.goto("/library?tab=following");
  await expect(visible(page.getByText(/not a portfolio/)).first()).toBeVisible();

  await tabs.getByRole("link", { name: /^Collections/ }).click();
  await page.waitForURL(/tab=collections/);
  await expect(visible(page.getByText("No collections yet"))).toBeVisible();
});

test("create a collection, add and reorder indices, rename it, then delete it", async () => {
  await open(page, "/library?tab=collections");
  const collectionName = `Picks ${token}`;
  await visible(page.getByRole("button", { name: "New collection" }))
    .first()
    .click();
  const createDialog = page.getByRole("dialog");
  await createDialog.getByLabel("Name").fill(collectionName);
  await createDialog.getByRole("button", { name: "Create collection" }).click();
  await page.waitForURL(/\/collections\//, { timeout: 30_000 });
  const collectionUrl = page.url();
  await expect(
    visible(page.getByRole("heading", { level: 1, name: collectionName })),
  ).toBeVisible();

  // Add two indices from the library.
  await visible(page.getByRole("button", { name: "Add indices" }))
    .first()
    .click();
  const addDialog = page.getByRole("dialog");
  for (const name of [names.public, FOLLOWED.name]) {
    const add = addDialog.getByRole("button", { name: `Add “${name}”` });
    await withServerAction(page, () => add.click());
    await expect(add).toHaveCount(0);
  }
  await page.keyboard.press("Escape");
  await page.reload();
  const cards = visible(page.getByTestId("collection-item"));
  await expect(cards).toHaveCount(2);
  const before = await cards.locator("h3").allInnerTexts();
  expect(new Set(before)).toEqual(new Set([names.public, FOLLOWED.name]));

  // Reorder: move the first one down; the order survives a reload.
  await withServerAction(page, () =>
    page.getByRole("button", { name: `Move “${before[0]}” down` }).click(),
  );
  await expect(cards.locator("h3")).toHaveText([before[1]!, before[0]!]);
  await page.reload();
  await expect(visible(page.getByTestId("collection-item")).locator("h3")).toHaveText([
    before[1]!,
    before[0]!,
  ]);

  // Rename.
  const renamed = `${collectionName} renamed`;
  await visible(page.getByRole("button", { name: "Edit", exact: true }))
    .first()
    .click();
  const editDialog = page.getByRole("dialog");
  await editDialog.getByLabel("Name").fill(renamed);
  await editDialog.getByRole("button", { name: "Save changes" }).click();
  await expect(visible(page.getByRole("heading", { level: 1, name: renamed }))).toBeVisible();
  await open(page, "/library?tab=collections");
  await expect(
    visible(page.getByTestId("collection-card").filter({ hasText: renamed })),
  ).toHaveCount(1);

  // Delete.
  await page.goto(collectionUrl);
  await visible(page.getByRole("button", { name: "Delete", exact: true }))
    .first()
    .click();
  await page.getByRole("button", { name: "Delete collection" }).click();
  await page.waitForURL(/\/library\?tab=collections/, { timeout: 30_000 });
  await expect(visible(page.getByText("No collections yet"))).toBeVisible();
  await page.goto(collectionUrl);
  await expectNotFound(page);
});

test("compare two indices from an index page", async () => {
  await open(page, "/i/ai-revolution");
  if (isMobile(test.info())) {
    await indexActions(page).getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Compare" }).click();
  } else {
    await indexActions(page).getByRole("link", { name: "Compare" }).click();
  }
  await page.waitForURL(/\/compare\?i=ai-revolution/);
  await visible(page.getByRole("button", { name: /Add index/ }))
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Add an index" });
  await dialog
    .getByRole("searchbox", { name: "Search indices" })
    .or(dialog.getByLabel("Search indices"))
    .first()
    .fill("semiconductor");
  await dialog
    .getByRole("button", { name: /^Add “.*Semiconductor/ })
    .first()
    .click();
  await page.waitForURL(/i=ai-revolution(,|%2C)semiconductor-supply-chain/);

  const chips = visible(page.getByRole("group", { name: "Indices being compared" }));
  await expect(chips).toContainText("The AI Revolution Index");
  await expect(chips).toContainText(/Semiconductor/);
  await expect(
    visible(page.getByRole("radiogroup", { name: "Chart period" })).first(),
  ).toBeVisible();
  await expect(visible(page.getByTestId("overlap-pair"))).toHaveCount(1);
  await expect(visible(main(page).getByText("Sector exposure")).first()).toBeVisible();

  await visible(page.getByRole("radio", { name: /5 years/i }))
    .first()
    .click();
  await expect(page).toHaveURL(/period=5Y/);
});
