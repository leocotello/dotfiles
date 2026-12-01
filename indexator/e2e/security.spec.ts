import { expect, test, type APIRequestContext } from "@playwright/test";

import { uniqueToken } from "./support/helpers";

/**
 * Platform-level guarantees that only exist in a production build: response headers, and that a
 * response for one address never carries the address another visitor asked for (route shells are
 * shared between visitors).
 */

const PREFETCH = { RSC: "1", "Next-Router-Prefetch": "1" };
const PREFETCH_FULL = { ...PREFETCH, "Next-Router-Segment-Prefetch": "/_full" };
const PREFETCH_TREE = { ...PREFETCH, "Next-Router-Segment-Prefetch": "/_tree" };

async function expectNoTrace(
  request: APIRequestContext,
  path: string,
  secret: string,
): Promise<void> {
  const variants: Record<string, string>[] = [
    PREFETCH,
    PREFETCH_FULL,
    PREFETCH_TREE,
    { RSC: "1" },
    {},
  ];
  for (const headers of variants) {
    const response = await request.get(path, { headers });
    const label = `${path} with ${JSON.stringify(headers)}`;
    expect(await response.text(), label).not.toContain(secret);
    expect(JSON.stringify(response.headers()), label).not.toContain(secret);
  }
}

test("baseline security headers on pages, API routes and redirects", async ({ request }) => {
  for (const path of ["/", "/sign-in", "/i/ai-revolution", "/api/search?q=a", "/no-such-page"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["x-frame-options"], path).toBe("DENY");
    expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"], path).toContain("camera=()");
    const csp = headers["content-security-policy"] ?? "";
    for (const directive of [
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ]) {
      expect(csp, path).toContain(directive);
    }
    expect(headers["strict-transport-security"], path).toContain("max-age=");
    expect(headers["x-powered-by"], path).toBeUndefined();
  }
});

test("a prefetch of one address never returns the address someone else visited", async ({
  request,
  playwright,
  baseURL,
}) => {
  const victim = await playwright.request.newContext({ baseURL });
  try {
    const slug = `zz-victim-${uniqueToken("")}`;
    const query = `victimquery${uniqueToken("")}`;
    const marker = `victimmarker${uniqueToken("")}`;
    await victim.get(`/i/${slug}?marker=${marker}`);
    await victim.get(`/search?q=${query}`);
    await victim.get(`/compare?i=${slug}`);
    await victim.get(`/collections/${marker}`);
    await victim.get(`/u/${marker}`);

    await expectNoTrace(request, "/i/some-other-index", slug);
    await expectNoTrace(request, "/i/some-other-index", marker);
    await expectNoTrace(request, "/search?q=other", query);
    await expectNoTrace(request, "/compare?i=other", slug);
    await expectNoTrace(request, "/collections/other", marker);
    await expectNoTrace(request, "/u/other", marker);
  } finally {
    await victim.dispose();
  }
});

test("whole-route prefetches are refused; the segments the router asks for still work", async ({
  request,
}) => {
  for (const path of ["/i/ai-revolution", "/search?q=chips", "/explore"]) {
    for (const headers of [PREFETCH, PREFETCH_FULL]) {
      const response = await request.get(path, { headers });
      expect(response.status(), path).toBe(404);
      expect(await response.text(), path).toBe("");
    }
    const tree = await request.get(path, { headers: PREFETCH_TREE });
    expect(tree.status(), path).toBe(200);
    expect(tree.headers()["content-type"], path).toContain("text/x-component");
  }
});

test("a reset link moves its token out of the address before any page renders", async ({
  request,
  playwright,
  baseURL,
}) => {
  const token = `ResetTokenProbe${uniqueToken("")}0123456789abcdefghij`;
  const victim = await playwright.request.newContext({ baseURL });
  try {
    const landing = await victim.get(`/reset-password/${token}`, { maxRedirects: 0 });
    expect(landing.status()).toBe(303);
    expect(landing.headers()["location"]).toBe("/reset-password");
    expect(landing.headers()["cache-control"]).toContain("no-store");
    // The page the browser ends on has no token in its address or its markup.
    const page = await victim.get(`/reset-password/${token}`);
    expect(new URL(page.url()).pathname).toBe("/reset-password");
    expect(await page.text()).not.toContain(token);
  } finally {
    await victim.dispose();
  }
  await expectNoTrace(request, "/reset-password/x", token);
  await expectNoTrace(request, "/reset-password", token);
});
