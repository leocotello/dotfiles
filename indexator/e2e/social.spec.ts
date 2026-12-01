import { expect, test, type Locator, type Page } from "@playwright/test";

import { newAccount, signUp, type TestAccount } from "./support/auth";
import { createIndex } from "./support/builder";
import {
  indexActions as actions,
  followIndexButton,
  likeButton,
  saveButton,
} from "./support/index-page";
import {
  isMobile,
  main,
  open,
  parseFormatted,
  uniqueToken,
  visible,
  withServerAction,
} from "./support/helpers";

/**
 * Two fresh accounts: the creator publishes a public index, the fan follows, likes, saves,
 * comments and follows the creator; each side sees the other's notifications.
 */
test.describe.configure({ mode: "serial" });

let creator: TestAccount;
let fan: TestAccount;
let creatorPage: Page;
let fanPage: Page;
let indexName: string;
let indexPath: string;
const comment = `Interesting basket ${uniqueToken("c")}`;
const reply = `Thanks for reading ${uniqueToken("r")}`;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  creatorPage = await (await browser.newContext()).newPage();
  fanPage = await (await browser.newContext()).newPage();
  creator = await signUp(creatorPage, newAccount("creator"));
  fan = await signUp(fanPage, newAccount("fan"));
  indexName = `Social Basket ${uniqueToken("")}`;
  indexPath = await createIndex(creatorPage, {
    name: indexName,
    tickers: ["NVDA", "AMD", "AVGO"],
    visibility: "public",
  });
});

test.afterAll(async () => {
  await creatorPage?.context().close();
  await fanPage?.context().close();
});

function counts(page: Page) {
  return visible(page.getByTestId("community-counts")).first();
}

async function count(page: Page, label: "Likes" | "Followers" | "Saves" | "Duplicates") {
  const stat = counts(page)
    .locator('[data-slot="stat"]')
    .filter({ has: page.getByText(label, { exact: true }) });
  return parseFormatted(await stat.locator("dd").innerText());
}

function bell(page: Page): Locator {
  return visible(page.getByRole("link", { name: /^Notifications/ })).first();
}

test("follow, like and save an index: the state and the counts persist after reload", async () => {
  const page = fanPage;
  await open(page, indexPath);
  const before = {
    likes: await count(page, "Likes"),
    followers: await count(page, "Followers"),
    saves: await count(page, "Saves"),
  };

  await expect(followIndexButton(page)).toHaveAttribute("aria-pressed", "false");
  await withServerAction(page, () => followIndexButton(page).click());
  await expect(followIndexButton(page)).toHaveAttribute("aria-pressed", "true");

  await expect(likeButton(page)).toHaveAttribute("aria-pressed", "false");
  await withServerAction(page, () => likeButton(page).click());
  await expect(likeButton(page)).toHaveAttribute("aria-pressed", "true");

  await expect(saveButton(page)).toHaveAttribute("aria-pressed", "false");
  await saveButton(page).click();
  await expect(saveButton(page)).toHaveAttribute("aria-pressed", "true");
  const menu = page.getByRole("dialog", { name: "Save to collections" });
  await expect(menu).toBeVisible();
  // Server actions run one after another; wait until the save and the collections load are done.
  await expect(menu.getByText("No collections yet. Create one below.")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(followIndexButton(page)).toHaveAttribute("aria-pressed", "true");
  await expect(likeButton(page)).toHaveAttribute("aria-pressed", "true");
  await expect(saveButton(page)).toHaveAttribute("aria-pressed", "true");
  expect(await count(page, "Likes")).toBe(before.likes + 1);
  expect(await count(page, "Followers")).toBe(before.followers + 1);
  expect(await count(page, "Saves")).toBe(before.saves + 1);

  // The fan's library reflects it.
  await open(page, "/library?tab=following");
  await expect(
    visible(page.getByTestId("library-item").filter({ hasText: indexName })),
  ).toHaveCount(1);
  await open(page, "/library?tab=saved");
  await expect(
    visible(page.getByTestId("library-item").filter({ hasText: indexName })),
  ).toHaveCount(1);
});

test("comment, reply from the creator, and delete", async () => {
  await open(fanPage, indexPath);
  const composer = visible(fanPage.getByLabel("Add a comment")).first();
  await composer.fill(comment);
  await visible(fanPage.getByRole("button", { name: "Post comment" }))
    .first()
    .click();
  const fanComment = visible(fanPage.locator("article").filter({ hasText: comment })).first();
  await expect(fanComment).toBeVisible();
  await expect(fanComment).not.toHaveAttribute("aria-busy", "true");

  // The creator is told, then replies to it.
  await open(creatorPage, "/notifications");
  await expect(
    main(creatorPage).getByText(`${fan.displayName} commented on ${indexName}`).first(),
  ).toBeVisible();
  await open(creatorPage, indexPath);
  const thread = visible(
    creatorPage.locator("li").filter({ has: creatorPage.locator("article", { hasText: comment }) }),
  ).last();
  await thread
    .getByRole("button", { name: `Reply to ${fan.displayName}` })
    .first()
    .click();
  await visible(thread.locator("textarea")).first().fill(reply);
  await visible(thread.getByRole("button", { name: "Post reply" }))
    .first()
    .click();
  await expect(
    visible(creatorPage.locator("article").filter({ hasText: reply })).first(),
  ).toBeVisible();

  // Both persist for the fan after a reload; the fan deletes their own comment.
  await fanPage.reload();
  await fanPage.waitForLoadState("networkidle");
  await expect(visible(fanPage.locator("article").filter({ hasText: comment }))).toHaveCount(1);
  await expect(visible(fanPage.locator("article").filter({ hasText: reply }))).toHaveCount(1);
  await visible(fanPage.locator("article").filter({ hasText: comment }))
    .getByRole("button", { name: "Delete your comment" })
    .click();
  await withServerAction(fanPage, () =>
    visible(fanPage.getByRole("button", { name: "Delete comment" })).click(),
  );
  await expect(visible(fanPage.locator("article").filter({ hasText: comment }))).toHaveCount(0);
  await fanPage.reload();
  await fanPage.waitForLoadState("networkidle");
  await expect(visible(fanPage.locator("article").filter({ hasText: comment }))).toHaveCount(0);
  await expect(visible(fanPage.locator("article").filter({ hasText: reply }))).toHaveCount(1);
});

test("follow the creator: the follower count changes and persists", async () => {
  const page = fanPage;
  await open(page, `/u/${creator.username}`);
  const followers = visible(page.getByRole("link", { name: /\bfollowers?$/ })).first();
  const before = parseFormatted(await followers.innerText());
  // The accessible name is "Follow <name>" and becomes "Following <name>" once pressed.
  const followCreator = () =>
    visible(
      page.getByRole("button", { name: new RegExp(`^Follow(ing)? ${creator.displayName}$`) }),
    );
  const follow = followCreator();
  await expect(follow).toHaveAttribute("aria-pressed", "false");
  await withServerAction(page, () => follow.click());
  await expect(follow).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => parseFormatted(await followers.innerText())).toBe(before + 1);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(followCreator()).toHaveAttribute("aria-pressed", "true");
  await expect(followCreator()).toHaveAccessibleName(`Following ${creator.displayName}`);
  await page.goto(`/u/${creator.username}?tab=followers`);
  await expect(visible(main(page).locator(`a[href="/u/${fan.username}"]`)).first()).toBeVisible();
});

test("notifications reach the other party, and mark-all-read clears the badge", async () => {
  const page = creatorPage;
  await open(page, "/notifications");
  const list = main(page);
  for (const message of [
    `${fan.displayName} started following you`,
    `${fan.displayName} followed your index ${indexName}`,
    `${fan.displayName} liked your index ${indexName}`,
  ]) {
    await expect(list.getByText(message).first(), message).toBeVisible();
  }
  // Deleting a comment withdraws its notification.
  await expect(list.getByText(`${fan.displayName} commented on ${indexName}`)).toHaveCount(0);
  await expect(bell(page)).toHaveAccessibleName(/\d+ unread/);
  await expect(visible(page.getByText(/^\d+ unread notifications?$/))).toBeVisible();

  await withServerAction(page, () =>
    visible(page.getByRole("button", { name: "Mark all as read" })).click(),
  );
  await expect(visible(page.getByText("You are all caught up."))).toBeVisible();
  await expect(bell(page)).not.toHaveAccessibleName(/unread/);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(visible(page.getByText("You are all caught up."))).toBeVisible();
  await expect(bell(page)).not.toHaveAccessibleName(/unread/);

  // The fan was told about the creator's reply.
  await open(fanPage, "/notifications");
  await expect(
    main(fanPage)
      .getByText(`${creator.displayName} replied to your comment on ${indexName}`)
      .first(),
  ).toBeVisible();
  await expect(bell(fanPage)).toHaveAccessibleName(/1 unread/);
});

test("duplicate an index into an attributed private draft", async () => {
  const page = fanPage;
  await open(page, indexPath);
  if (isMobile(test.info())) {
    // The phone action bar keeps Duplicate in its "More actions" menu.
    await actions(page).getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
  } else {
    await actions(page).getByRole("link", { name: "Duplicate" }).click();
  }
  await page.waitForURL(/\/create\?.*draft=/, { timeout: 30_000 });
  await expect(
    visible(page.getByText(new RegExp(`Based on ${indexName} by @${creator.username}`))).first(),
  ).toBeVisible();
  await open(page, "/library?tab=drafts");
  await expect(
    visible(page.getByTestId("library-item").filter({ hasText: indexName })).first(),
  ).toBeVisible();
});
