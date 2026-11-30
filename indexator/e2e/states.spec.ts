import { expect, test, type Page } from "@playwright/test";

import { demoContext, newAccount, signUp } from "./support/auth";
import {
  collectConsoleErrors,
  expectNotFound,
  main,
  open,
  uniqueToken,
  visible,
} from "./support/helpers";
import { DEMO_ROUTES, GUEST_ROUTES } from "./support/routes";

test("a fresh account sees empty states with a way forward: home, every library tab, notifications", async ({
  page,
}) => {
  await signUp(page, newAccount("empty"));

  await open(page, "/");
  for (const title of [
    "You have not created an index yet",
    "You are not following any indices yet",
  ]) {
    await expect(visible(page.getByText(title)).first(), title).toBeVisible();
  }
  await expect(visible(main(page).getByRole("link", { name: /Create/ })).first()).toBeVisible();
  await expect(visible(main(page).getByRole("link", { name: /Continue your draft/ }))).toHaveCount(
    0,
  );

  const shelves: [string, string, string][] = [
    ["/library", "No public indices yet", "Create an index"],
    ["/library?tab=private", "No private indices", "Create an index"],
    ["/library?tab=drafts", "No drafts", "Create an index"],
    ["/library?tab=following", "You are not following any indices", "Explore indices"],
    ["/library?tab=saved", "Nothing saved yet", "Explore indices"],
    ["/library?tab=collections", "No collections yet", "New collection"],
  ];
  for (const [path, title, action] of shelves) {
    await open(page, path);
    await expect(visible(page.getByText(title, { exact: true })), path).toBeVisible();
    await expect(
      visible(
        main(page)
          .getByRole("link", { name: action })
          .or(main(page).getByRole("button", { name: action })),
      ).first(),
      `${path} action`,
    ).toBeVisible();
    await expect(visible(page.getByTestId("library-item"))).toHaveCount(0);
  }

  await open(page, "/notifications");
  await expect(visible(page.getByText("No notifications yet"))).toBeVisible();
  await expect(visible(page.getByRole("button", { name: "Mark all as read" }))).toHaveCount(0);
});

test("unknown slugs, usernames, symbols and collections show the 404 screen inside the shell", async ({
  page,
}) => {
  const missing = uniqueToken("missing");
  for (const path of [
    `/i/${missing}`,
    `/u/${missing}`,
    "/stocks/NOPE.XNAS",
    `/collections/${missing}`,
    `/explore/${missing}`,
    `/${missing}`,
  ]) {
    await page.goto(path);
    await expectNotFound(page);
    await expect(visible(main(page).getByRole("link")).first(), path).toBeVisible();
  }
});

async function walk(page: Page, routes: readonly string[]) {
  const errors = collectConsoleErrors(page);
  const overflowing: string[] = [];
  for (const route of routes) {
    await open(page, route);
    const excess = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    if (excess > 0) overflowing.push(`${route} (+${excess}px)`);
  }
  return { errors, overflowing };
}

test("main routes as a guest: no console errors and no horizontal overflow", async ({ page }) => {
  test.setTimeout(180_000);
  const { errors, overflowing } = await walk(page, GUEST_ROUTES);
  expect(overflowing).toEqual([]);
  expect(errors).toEqual([]);
});

test("main routes as the demo account: no console errors and no horizontal overflow", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const context = await demoContext(browser);
  const page = await context.newPage();
  const { errors, overflowing } = await walk(page, DEMO_ROUTES);
  await context.close();
  expect(overflowing).toEqual([]);
  expect(errors).toEqual([]);
});
