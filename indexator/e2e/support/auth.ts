import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from "@playwright/test";

import { isMobile, uniqueToken, visible } from "./helpers";

export interface TestAccount {
  email: string;
  password: string;
  username: string;
  displayName: string;
}

export const DEMO_USERNAME = "demo";

export function newAccount(label = "u"): TestAccount {
  const token = uniqueToken(label);
  return {
    email: `${token}@e2e.example`,
    password: `Correct horse ${token} 9`,
    username: token.slice(0, 20),
    displayName: `E2E ${label.toUpperCase()} ${token.slice(-4)}`,
  };
}

/**
 * Registers through /sign-up and lands on onboarding. With `onboarding: "skip"` it also skips
 * the interest picker and waits for the destination.
 */
export async function signUp(
  page: Page,
  account: TestAccount = newAccount(),
  options: { next?: string; onboarding?: "skip" | "stay" } = {},
): Promise<TestAccount> {
  const next = options.next ? `?next=${encodeURIComponent(options.next)}` : "";
  await page.goto(`/sign-up${next}`);
  const form = page.locator("form").filter({ has: page.locator('input[name="displayName"]') });
  await visible(form.getByLabel("Name", { exact: true })).fill(account.displayName);
  await visible(form.getByLabel("Email", { exact: true })).fill(account.email);
  await visible(form.getByLabel("Username", { exact: true })).fill(account.username);
  await visible(form.getByLabel("Password", { exact: true })).fill(account.password);
  await visible(form.getByRole("button", { name: "Create account" })).click();
  await page.waitForURL(/\/onboarding/, { timeout: 30_000 });
  if ((options.onboarding ?? "skip") === "skip") {
    await visible(page.getByRole("button", { name: "Skip for now" })).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/onboarding"), { timeout: 30_000 });
  }
  return account;
}

/** A browser context already signed in as a brand-new account (onboarding skipped). */
export async function newSignedInPage(
  browser: Browser,
  label = "u",
): Promise<{ page: Page; account: TestAccount; close: () => Promise<void> }> {
  // Inside Playwright Test, newContext() inherits the project's options (baseURL, viewport, touch).
  const context = await browser.newContext();
  const page = await context.newPage();
  const account = await signUp(page, newAccount(label));
  return { page, account, close: () => context.close() };
}

export async function signInWithPassword(
  page: Page,
  email: string,
  password: string,
  next?: string,
): Promise<void> {
  await page.goto(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in");
  await visible(page.getByLabel("Email", { exact: true })).fill(email);
  await visible(page.getByLabel("Password", { exact: true })).fill(password);
  await visible(page.getByRole("button", { name: "Sign in", exact: true })).click();
}

export async function signInDemo(page: Page, next = "/"): Promise<void> {
  await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
  await visible(page.getByRole("button", { name: "Explore with the demo account" }))
    .first()
    .click();
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"), { timeout: 30_000 });
}

/** Opens the account menu (sidebar on desktop, avatar in the top bar on phones). */
export async function openAccountMenu(page: Page, testInfo: TestInfo, username: string) {
  const trigger = isMobile(testInfo)
    ? page.getByRole("button", { name: /^Account menu for / })
    : page.locator('aside button[aria-haspopup="menu"]').filter({ hasText: `@${username}` });
  await visible(trigger).first().click();
  await expect(page.getByRole("menu")).toBeVisible();
}

export async function signOut(page: Page, testInfo: TestInfo, username: string): Promise<void> {
  await openAccountMenu(page, testInfo, username);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 30_000 });
  await expect
    .poll(async () => (await page.context().cookies()).some((c) => /session/.test(c.name)))
    .toBe(false);
}

type StorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;
let demoState: Promise<StorageState> | null = null;

/**
 * A new context signed in as the demo account. The sign-in happens once per worker and its
 * storage state is reused, so read-only checks do not sign in over and over.
 */
export async function demoContext(browser: Browser): Promise<BrowserContext> {
  demoState ??= (async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await signInDemo(page);
    const state = await context.storageState();
    await context.close();
    return state;
  })();
  return browser.newContext({ storageState: await demoState });
}
