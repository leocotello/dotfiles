import { expect, test } from "@playwright/test";

import { newAccount, signUp } from "./support/auth";
import { addCompany, continueTo, fillNameStep } from "./support/builder";
import { open, parseCsv, parseFormatted, uniqueToken, visible } from "./support/helpers";

/** Formats an ISO date the way the app does ("Jan 4, 2021"). */
function displayDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

for (const slug of ["ai-revolution", "global-energy"]) {
  test(`${slug}: the values CSV starts at 1000.00 and ends at the level on the page`, async ({
    page,
    request,
  }) => {
    const response = await request.get(`/api/indices/${slug}/csv?kind=values`);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/csv");
    const body = await response.text();
    expect(body).toContain("DEMO DATA");
    expect(body).toContain("Base value 1000 on the start date.");
    const { header, rows } = parseCsv(body);
    expect(header).toEqual(
      expect.arrayContaining(["date", "price_return_level", "total_return_level", "track_record"]),
    );
    expect(rows.length).toBeGreaterThan(250);

    const first = rows[0]!;
    expect(Number(first.price_return_level).toFixed(2)).toBe("1000.00");
    expect(Number(first.total_return_level).toFixed(2)).toBe("1000.00");

    let previousDate = "";
    for (const row of rows) {
      for (const column of ["price_return_level", "total_return_level"] as const) {
        const value = Number(row[column]);
        expect(Number.isFinite(value) && value > 0, `${row.date} ${column}=${row[column]}`).toBe(
          true,
        );
      }
      expect(row.date > previousDate, `dates ascend at ${row.date}`).toBe(true);
      expect(["backtest", "live"]).toContain(row.track_record);
      previousDate = row.date;
    }

    // The page states the same start date and shows the last CSV value as its level.
    await open(page, `/i/${slug}`);
    const caption = visible(page.getByText(/Started at 1,000 on /)).first();
    await expect(caption).toContainText(`Started at 1,000 on ${displayDate(first.date!)}.`);
    const last = rows.at(-1)!;
    await expect(caption).toContainText(`as of ${displayDate(last.date!)}`);
    const captionText = await caption.innerText();
    const column = captionText.startsWith("Price return")
      ? "price_return_level"
      : "total_return_level";
    const level = parseFormatted(
      await visible(page.getByTestId("index-level")).first().innerText(),
    );
    expect(level.toFixed(2)).toBe(Number(last[column]).toFixed(2));
  });

  test(`${slug}: the constituents CSV weights total exactly 100.00%`, async ({ request }) => {
    const response = await request.get(`/api/indices/${slug}/csv?kind=constituents`);
    expect(response.status()).toBe(200);
    const { rows } = parseCsv(await response.text());
    expect(rows.length).toBeGreaterThanOrEqual(2);
    const sum = (column: string) => rows.reduce((total, row) => total + Number(row[column]), 0);
    expect(sum("target_weight_pct").toFixed(2)).toBe("100.00");
    expect(sum("current_weight_pct").toFixed(2)).toBe("100.00");
    for (const row of rows) {
      expect(Number(row.target_weight_pct)).toBeGreaterThan(0);
      expect(row.demo_data).toBe("yes");
    }
  });
}

test("the builder shows equal weights for three companies as 33.34 / 33.33 / 33.33", async ({
  page,
}) => {
  await signUp(page, newAccount("calc"));
  await page.goto("/create");
  await fillNameStep(page, `Equal Three ${uniqueToken("")}`);
  await continueTo(page, "Add companies");
  for (const ticker of ["NVDA", "AAPL", "MSFT"]) await addCompany(page, ticker);
  await continueTo(page, "Set the weights");
  await expect(visible(page.getByRole("radio", { name: /^Equal weight/ }))).toBeChecked();
  const list = visible(
    page.locator("section").filter({ has: page.getByRole("heading", { name: "Equal weights" }) }),
  );
  await expect(list.locator("li")).toHaveCount(3);
  await expect(list.locator("li span").filter({ hasText: /^\d+\.\d{2}%$/ })).toHaveText([
    "33.34%",
    "33.33%",
    "33.33%",
  ]);
});

test("period buttons longer than the history are disabled", async ({ page }) => {
  // latam-digital starts on 2022-01-03, less than five years ago.
  await open(page, "/i/latam-digital");
  const periods = visible(page.getByRole("radiogroup", { name: /period/i })).first();
  await expect(periods.getByRole("radio", { name: "5 years" })).toBeDisabled();
  for (const name of ["1 year", "All"]) {
    await expect(periods.getByRole("radio", { name, exact: false }).first()).toBeEnabled();
  }
  // An index with more than five years of history allows 5Y.
  await open(page, "/i/global-energy");
  await expect(
    visible(page.getByRole("radiogroup", { name: /period/i }))
      .first()
      .getByRole("radio", { name: "5 years" }),
  ).toBeEnabled();
});
