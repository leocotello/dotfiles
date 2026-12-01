import { expect, test, type Page } from "@playwright/test";

import {
  DEMO_USERNAME,
  newAccount,
  openAccountMenu,
  signInDemo,
  signInWithPassword,
  signOut,
  signUp,
} from "./support/auth";
import { main, open, visible } from "./support/helpers";

function formAlert(page: Page) {
  return visible(page.locator("main [role=alert]")).first();
}

async function sessionCookie(page: Page) {
  return (await page.context().cookies()).find((cookie) => /session/.test(cookie.name));
}

test("sign-in rejects empty fields and a wrong password without revealing which was wrong", async ({
  page,
}) => {
  const account = await signUp(page, newAccount("signin"));
  await page.context().clearCookies();

  await page.goto("/sign-in");
  await visible(page.getByRole("button", { name: "Sign in", exact: true })).click();
  expect(await visible(page.locator('main [aria-invalid="true"]')).count()).toBeGreaterThan(0);
  expect(await sessionCookie(page)).toBeUndefined();

  await signInWithPassword(page, account.email, "definitely the wrong one 1");
  await expect(formAlert(page)).toHaveText("Incorrect email or password.");
  await expect(visible(page.getByLabel("Email", { exact: true }))).toHaveValue(account.email);
  await expect(page).toHaveURL(/\/sign-in/);

  await signInWithPassword(page, `nobody-${account.email}`, account.password);
  await expect(formAlert(page)).toHaveText("Incorrect email or password.");
  expect(await sessionCookie(page)).toBeUndefined();

  await signInWithPassword(page, account.email, account.password);
  await page.waitForURL((url) => url.pathname === "/");
  expect(await sessionCookie(page)).toBeDefined();
});

test("sign out from the account menu ends the session", async ({ page }, testInfo) => {
  const account = await signUp(page, newAccount("signout"));
  await open(page, "/library");
  await signOut(page, testInfo, account.username);
  await expect(visible(page.locator('a[href^="/sign-in"]')).first()).toBeVisible();
  await page.goto("/settings");
  await page.waitForURL(/\/sign-in\?next=/);
});

test("forgot password: mailbox link, reset, then sign in with the new password", async ({
  page,
}) => {
  const account = await signUp(page, newAccount("reset"));
  await page.context().clearCookies();
  const newPassword = `Brand new secret ${Date.now()} 7`;

  await page.goto("/sign-in");
  await visible(page.getByRole("link", { name: "Forgot password?" })).click();
  await page.waitForURL(/\/forgot-password/);
  await visible(page.getByLabel("Email", { exact: true })).fill(account.email);
  await visible(page.getByRole("button", { name: "Send reset link" })).click();
  await expect(visible(page.getByRole("heading", { name: "Check your email" }))).toBeVisible();

  // The dev outbox (e-mail is sent after the response, so allow a moment).
  const email = page.locator("article").filter({ hasText: account.email }).first();
  await expect(async () => {
    await page.goto("/dev/mailbox");
    await expect(email).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  const resetHref = await email.locator('a[href*="/reset-password/"]').first().getAttribute("href");
  expect(resetHref).toBeTruthy();
  await page.goto(resetHref!);
  await expect(
    visible(page.getByRole("heading", { level: 1, name: "Choose a new password" })),
  ).toBeVisible();
  // The token left the address before the form rendered (it travels in an httpOnly cookie).
  expect(new URL(page.url()).pathname).toBe("/reset-password");
  expect(await page.content()).not.toContain(resetHref!.split("/reset-password/")[1]);

  await visible(page.getByLabel("New password", { exact: true })).fill(newPassword);
  await visible(page.getByLabel("Confirm new password")).fill(`${newPassword}x`);
  await visible(page.getByRole("button", { name: "Save new password" })).click();
  await expect(visible(page.locator('[aria-invalid="true"]')).first()).toBeVisible();
  await visible(page.getByLabel("Confirm new password")).fill(newPassword);
  await visible(page.getByRole("button", { name: "Save new password" })).click();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 30_000 });
  expect(await sessionCookie(page)).toBeDefined();

  // The link is single-use.
  await page.goto(resetHref!);
  await expect(
    visible(page.getByRole("heading", { level: 1, name: "This link no longer works" })),
  ).toBeVisible();

  // Old password fails, new one works.
  await page.context().clearCookies();
  await signInWithPassword(page, account.email, account.password);
  await expect(formAlert(page)).toHaveText("Incorrect email or password.");
  await signInWithPassword(page, account.email, newPassword);
  await page.waitForURL((url) => url.pathname === "/");
  expect(await sessionCookie(page)).toBeDefined();
});

test("an open-redirect attempt in ?next lands on the home page", async ({ page }) => {
  const account = await signUp(page, newAccount("redirect"));
  for (const next of ["https://evil.example", "//evil.example/path", "/\\evil.example"]) {
    await page.context().clearCookies();
    await signInWithPassword(page, account.email, account.password, next);
    await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"), { timeout: 30_000 });
    const url = new URL(page.url());
    expect(url.host, next).toBe(new URL(test.info().project.use.baseURL!).host);
    expect(url.pathname, next).toBe("/");
  }
  // A safe local path is honoured.
  await page.context().clearCookies();
  await signInWithPassword(page, account.email, account.password, "/explore?period=1M");
  await page.waitForURL(/\/explore\?period=1M$/);
});

test("settings: the profile edit and the theme persist", async ({ page }, testInfo) => {
  const account = await signUp(page, newAccount("settings"));
  const newName = `Renamed ${account.username.slice(-5)}`;
  const bio = "Tracking ideas about grids and batteries.";

  await open(page, "/settings");
  await visible(page.getByLabel("Name", { exact: true })).fill(newName);
  await visible(page.getByRole("textbox", { name: /^Bio/ })).fill(bio);
  await visible(page.getByRole("button", { name: "Save profile" })).click();
  await expect(visible(page.getByText("Profile saved."))).toBeVisible();
  await page.reload();
  await expect(visible(page.getByLabel("Name", { exact: true }))).toHaveValue(newName);
  await expect(visible(page.getByRole("textbox", { name: /^Bio/ }))).toHaveValue(bio);
  await open(page, `/u/${account.username}`);
  await expect(visible(page.getByRole("heading", { level: 1 }))).toContainText(newName);
  await expect(visible(main(page).getByText(bio))).toBeVisible();

  // Theme: saved as a preference, applied after reload and again at the next sign-in.
  await open(page, "/settings");
  const preferences = page.locator("#preferences");
  await preferences.getByRole("radio", { name: "Dark" }).click();
  await expect(preferences.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("#preferences").getByRole("radio", { name: "Dark" })).toBeChecked();

  await signOut(page, testInfo, account.username);
  await page.context().clearCookies();
  await page.goto("/");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
  await signInWithPassword(page, account.email, account.password);
  await page.waitForURL((url) => url.pathname === "/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("demo sign-in opens the shared demo account", async ({ page }, testInfo) => {
  await signInDemo(page, "/library");
  await expect(page).toHaveURL(/\/library$/);
  await expect(visible(page.getByRole("heading", { level: 1, name: "My indices" }))).toBeVisible();
  await openAccountMenu(page, testInfo, DEMO_USERNAME);
  await page.getByRole("menuitem", { name: "Profile" }).click();
  await page.waitForURL(new RegExp(`/u/${DEMO_USERNAME}$`));
  await expect(visible(page.getByRole("heading", { level: 1 }))).toContainText("Demo");
});
