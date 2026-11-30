import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

/** Short, run-unique token for e-mails, usernames, slugs and names (lower-case, a–z0–9). */
export function uniqueToken(prefix = "e2e"): string {
  const time = Date.now().toString(36).slice(-6);
  const random = Math.random().toString(36).slice(2, 6);
  return `${prefix}${time}${random}`;
}

/**
 * Next keeps previously visited pages in the DOM as hidden copies, and the shell renders some
 * controls twice (sidebar and mobile bar), so every locator is narrowed to what is on screen.
 */
export function visible(locator: Locator): Locator {
  return locator.filter({ visible: true });
}

export function isMobile(testInfo: TestInfo): boolean {
  return testInfo.project.name === "mobile";
}

/** The `<main>` landmark of the page currently on screen. */
export function main(page: Page): Locator {
  return visible(page.locator("main#main, main")).first();
}

/** Waits until the page has a visible h1 and the network has settled (hydration done). */
export async function settle(page: Page): Promise<void> {
  await visible(page.locator("h1")).first().waitFor({ timeout: 30_000 });
  await page.waitForLoadState("networkidle").catch(() => undefined);
}

/** Navigates and waits for the page to settle. */
export async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await settle(page);
}

export const NOT_FOUND_HEADING = "This page is not in the index.";

/** The soft-404 screen inside the app shell (status is 200 because it streams after the shell). */
export async function expectNotFound(page: Page): Promise<void> {
  await expect(
    visible(page.getByRole("heading", { level: 1, name: NOT_FOUND_HEADING })),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-slot="app-shell"]')).toHaveCount(1);
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `horizontal overflow on ${page.url()}`).toBeLessThanOrEqual(0);
}

/**
 * Collects console errors and uncaught page errors. Resource 404s are left out: the soft-404
 * screens and the deliberate privacy probes produce them by design.
 */
export function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (/Failed to load resource: the server responded with a status of 404/.test(text)) return;
    errors.push(`${page.url()}: ${text.slice(0, 400)}`);
  });
  page.on("pageerror", (error) => errors.push(`${page.url()}: pageerror ${error.message}`));
  return errors;
}

/** Parses a formatted number such as "2,265.88" or "−24.26" into a JS number. */
export function parseFormatted(text: string): number {
  const cleaned = text.replace(/[,\s]/g, "").replace(/[−–]/g, "-");
  const match = /-?\d+(?:\.\d+)?/.exec(cleaned);
  if (!match) throw new Error(`No number in "${text}"`);
  return Number(match[0]);
}

/** Splits a CSV body (with `# ` preamble lines) into header + rows. Handles quoted fields. */
export function parseCsv(body: string): { header: string[]; rows: Record<string, string>[] } {
  const lines = body.split(/\r?\n/).filter((line) => line.length > 0 && !line.startsWith("#"));
  const split = (line: string): string[] => {
    const out: string[] = [];
    let field = "";
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const char = line[i];
      if (quoted) {
        if (char === '"' && line[i + 1] === '"') {
          field += '"';
          i += 1;
        } else if (char === '"') quoted = false;
        else field += char;
      } else if (char === '"') quoted = true;
      else if (char === ",") {
        out.push(field);
        field = "";
      } else field += char;
    }
    out.push(field);
    return out;
  };
  const [headerLine, ...rest] = lines;
  const header = split(headerLine ?? "");
  const rows = rest.map((line) => {
    const cells = split(line);
    return Object.fromEntries(header.map((name, i) => [name, cells[i] ?? ""]));
  });
  return { header, rows };
}

export interface FetchedResponse {
  status: number;
  contentType: string;
  body: Buffer;
  text: () => string;
}

/**
 * Fetches a same-origin URL from inside the page, so the request carries the browser's session.
 * Playwright's APIRequestContext does not send the `__Host-` session cookie (it is `Secure`) over
 * plain http, even though the browser treats 127.0.0.1 as a secure context.
 */
export async function fetchAsViewer(page: Page, path: string): Promise<FetchedResponse> {
  const result = await page.evaluate(async (url) => {
    const response = await fetch(url, { credentials: "same-origin", cache: "no-store" });
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return {
      status: response.status,
      contentType: response.headers.get("content-type") ?? "",
      base64: btoa(binary),
    };
  }, path);
  const body = Buffer.from(result.base64, "base64");
  return {
    status: result.status,
    contentType: result.contentType,
    body,
    text: () => body.toString("utf8"),
  };
}

/**
 * Runs `act` and waits for the Server Action it triggers to answer. Optimistic UI updates before
 * the server has stored anything, so a reload or navigation straight after a click can lose it.
 * (`waitForLoadState("networkidle")` does not help here: it resolves at once after page load.)
 */
export async function withServerAction(page: Page, act: () => Promise<void>): Promise<void> {
  const response = page.waitForResponse(
    (candidate) =>
      candidate.request().method() === "POST" &&
      Boolean(candidate.request().headers()["next-action"]),
  );
  await act();
  await response;
}
