import { expect, type Locator, type Page } from "@playwright/test";

import { visible, withServerAction } from "./helpers";

/** The index's own action row: inline in the header on desktop, the sticky bar on phones. */
export function indexActions(page: Page): Locator {
  return visible(page.locator('[data-layout="inline"], [data-layout="bar"]')).first();
}

export function followIndexButton(page: Page): Locator {
  return indexActions(page)
    .getByRole("button", { name: /^Follow(ing)? index( \d+)?$/ })
    .first();
}

export function likeButton(page: Page): Locator {
  return indexActions(page)
    .locator("button[aria-pressed]")
    .filter({ hasText: /^(Like|Liked)/ })
    .first();
}

export function saveButton(page: Page): Locator {
  return indexActions(page).locator('button[aria-haspopup="dialog"][aria-pressed]').first();
}

export async function followIndex(page: Page): Promise<void> {
  await expect(followIndexButton(page)).toHaveAttribute("aria-pressed", "false");
  await withServerAction(page, () => followIndexButton(page).click());
  await expect(followIndexButton(page)).toHaveAttribute("aria-pressed", "true");
}

/** Saves the index, waits for the collections menu to load (server actions run in order), closes it. */
export async function saveIndex(page: Page): Promise<Locator> {
  await expect(saveButton(page)).toHaveAttribute("aria-pressed", "false");
  await saveButton(page).click();
  await expect(saveButton(page)).toHaveAttribute("aria-pressed", "true");
  const menu = page.getByRole("dialog", { name: "Save to collections" });
  await expect(menu).toBeVisible();
  // Server actions run one after another: once the collections have loaded, the save is stored.
  await expect(menu.getByText(/Loading collections/)).toHaveCount(0);
  return menu;
}
