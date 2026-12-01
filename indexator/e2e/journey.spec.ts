import { expect, test } from "@playwright/test";

import { newAccount, signUp } from "./support/auth";
import {
  addCompany,
  continueButton,
  continueTo,
  fillNameStep,
  publish,
  selectedCompanies,
} from "./support/builder";
import { collectConsoleErrors, parseFormatted, uniqueToken, visible } from "./support/helpers";

test("register, onboard, build a custom-weighted index, publish it and open the shared link signed out", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const errors = collectConsoleErrors(page);
  const account = await signUp(page, newAccount("journey"), { onboarding: "stay" });

  // Onboarding: pick interests, Continue lands on the home dashboard.
  await expect(visible(page.getByRole("heading", { level: 1 }))).toBeVisible();
  const continueOnboarding = visible(page.getByRole("button", { name: "Continue", exact: true }));
  await expect(continueOnboarding).toBeDisabled();
  for (const interest of ["Technology", "Energy"]) {
    const chip = visible(page.getByRole("button", { name: interest, exact: true }));
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
  }
  await expect(visible(page.getByText("2 topics selected"))).toBeVisible();
  await continueOnboarding.click();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 30_000 });
  await expect(visible(page.getByRole("heading", { level: 1 }))).toContainText(
    account.displayName.split(" ")[0],
  );

  // Step 1: name.
  const name = `Journey ${uniqueToken("")}`;
  const slug = `journey-${uniqueToken("")}`;
  await page.goto("/create");
  await fillNameStep(page, name);
  expect(page.url()).toContain("draft=");

  // Step 2: four companies through search.
  await continueTo(page, "Add companies");
  expect(page.url()).toContain("step=companies");
  for (const ticker of ["NVDA", "AAPL", "MSFT", "AMZN"]) await addCompany(page, ticker);
  await expect(selectedCompanies(page)).toHaveCount(4);

  // Step 3: custom weights; Continue is blocked until they total exactly 100%.
  await continueTo(page, "Set the weights");
  await visible(page.getByRole("radio", { name: /Custom weight/ })).click();
  const weights = visible(page.getByRole("textbox", { name: /^Weight of .*, percent$/ }));
  await expect(weights).toHaveCount(4);
  const total = visible(page.getByTestId("weights-total-value"));
  await expect(total).toHaveText("100.00%");

  await weights.nth(0).fill("40");
  await weights.nth(0).press("Tab");
  await expect(total).toHaveText("115.00%");
  await expect(continueButton(page)).toBeDisabled();

  for (const index of [1, 2]) {
    await weights.nth(index).fill("20");
    await weights.nth(index).press("Tab");
  }
  await expect(total).toHaveText("105.00%");
  await expect(continueButton(page)).toBeDisabled();
  await weights.nth(3).fill("15");
  await weights.nth(3).press("Tab");
  await expect(total).toHaveText("95.00%");
  await expect(continueButton(page)).toBeDisabled();
  await weights.nth(3).fill("20");
  await weights.nth(3).press("Tab");
  await expect(total).toHaveText("100.00%");
  await expect(continueButton(page)).toBeEnabled();

  // Steps 4 and 5: rules, preview with a backtest, publish publicly at a custom address.
  await continueTo(page, "Choose the rules");
  await continueTo(page, "Preview and publish");
  await expect(visible(page.getByRole("heading", { name: "Sector exposure" }))).toBeVisible({
    timeout: 30_000,
  });
  const href = await publish(page, "public", slug);
  expect(href).toBe(`/i/${slug}`);

  // The share dialog exposes the full link.
  const dialog = page.getByRole("dialog", { name: "Share this index" });
  await visible(page.getByRole("button", { name: "Share", exact: true }))
    .first()
    .click();
  await expect(dialog).toBeVisible();
  const link = dialog.getByLabel(/link/i).first();
  await expect(link).toHaveValue(new RegExp(`^https?://[^/]+/i/${slug}$`));
  const sharedUrl = await link.inputValue();
  await page.keyboard.press("Escape");

  // A brand-new signed-out browser opens the link and sees the index.
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  const guestErrors = collectConsoleErrors(guest);
  const response = await guest.goto(sharedUrl);
  expect(response?.status()).toBe(200);
  await expect(visible(guest.getByRole("heading", { level: 1, name }))).toBeVisible();
  await expect(guest).toHaveTitle(new RegExp(name));
  const level = visible(guest.getByTestId("index-level")).first();
  await expect(level).toBeVisible();
  const value = parseFormatted(await level.innerText());
  expect(Number.isFinite(value) && value > 0).toBe(true);
  await expect(visible(guest.getByText(/Started at 1,000 on /))).toBeVisible();
  await expect(
    visible(guest.locator('[aria-roledescription="interactive chart"]')).first(),
  ).toBeVisible();
  await expect(visible(guest.getByTestId("constituent-row"))).toHaveCount(4);
  await expect(
    visible(guest.getByTestId("index-badges").getByRole("button", { name: /demo data/i })).first(),
  ).toBeVisible();
  await expect(visible(guest.getByText(/nothing here is investment advice/)).first()).toBeVisible();
  await expect(
    visible(guest.getByRole("link", { name: new RegExp(account.displayName) })).first(),
  ).toBeVisible();
  await guestContext.close();

  expect(errors).toEqual([]);
  expect(guestErrors).toEqual([]);
});

test("onboarding can be skipped and is not shown again", async ({ page }) => {
  await signUp(page, newAccount("skip"), { onboarding: "skip" });
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/onboarding");
  await page.waitForURL((url) => !url.pathname.startsWith("/onboarding"));
  await expect(visible(page.getByRole("heading", { level: 1 }))).toBeVisible();
});

test("the publish success screen takes focus and keeps a Share dialog opened right after publishing", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signUp(page, newAccount("share"), { onboarding: "skip" });
  await page.goto("/create");
  await fillNameStep(page, `Share ${uniqueToken("")}`);
  await continueTo(page, "Add companies");
  for (const ticker of ["NVDA", "AAPL"]) await addCompany(page, ticker);
  await continueTo(page, "Set the weights");
  await continueTo(page, "Choose the rules");
  await continueTo(page, "Preview and publish");
  await publish(page, "public");

  // Like every step, the success screen moves focus to its heading.
  await expect(visible(page.getByRole("heading", { level: 1 }))).toBeFocused();

  // The server refresh that follows publishing must not remount the screen and close the dialog.
  const dialog = page.getByRole("dialog", { name: "Share this index" });
  await visible(page.getByRole("button", { name: "Share", exact: true }))
    .first()
    .click();
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(2_000);
  await expect(dialog).toBeVisible();
});
