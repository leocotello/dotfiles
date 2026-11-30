import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { resetRateLimit } from "@/lib/auth/rate-limit";
import {
  createDraft,
  createPublished,
  seedIndexFixtures,
  type IndexFixtures,
} from "@/lib/indices/testing";
import type { SearchResults } from "@/lib/search/types";

const session = vi.hoisted(() => ({ viewer: null as { id: string } | null, ip: "203.0.113.7" }));

vi.mock("@/lib/auth", async () => {
  const { rateLimit } = await import("@/lib/auth/rate-limit");
  return { getViewer: async () => session.viewer, rateLimit };
});
vi.mock("@/lib/auth/cookies", () => ({ getClientIp: async () => session.ip }));

import { GET } from "./route";

let f: IndexFixtures;

function search(query: string): Promise<Response> {
  return GET(new NextRequest(`http://localhost/api/search?${query}`));
}

async function indexNames(query: string): Promise<string[]> {
  const response = await search(query);
  expect(response.status).toBe(200);
  const body = (await response.json()) as SearchResults;
  return body.indices.map((index) => index.name).sort();
}

beforeAll(async () => {
  f = await seedIndexFixtures();
  await createPublished(f, f.alice, { name: "Harbour Public" });
  await createPublished(f, f.alice, { name: "Harbour Private" }, { visibility: "private" });
  await createDraft(f, f.alice, { name: "Harbour Draft" });
});

beforeEach(async () => {
  session.viewer = null;
  session.ip = "203.0.113.7";
  await resetRateLimit("search:ip:203.0.113.7");
});

describe("GET /api/search", () => {
  it("answers for the session's viewer: private indices and drafts only for their owner", async () => {
    expect(await indexNames("q=harbour")).toEqual(["Harbour Public"]);

    session.viewer = { id: f.bob };
    expect(await indexNames("q=harbour&scope=indices&limit=20")).toEqual(["Harbour Public"]);

    session.viewer = { id: f.alice };
    expect(await indexNames("q=harbour")).toEqual([
      "Harbour Draft",
      "Harbour Private",
      "Harbour Public",
    ]);
  });

  it("is never cacheable", async () => {
    const response = await search("q=harbour");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Cookie");
  });

  it("rejects invalid parameters with 400", async () => {
    for (const query of ["scope=everything", "limit=0", "limit=21", `q=${"x".repeat(501)}`]) {
      const response = await search(query);
      expect(response.status, query).toBe(400);
      expect(((await response.json()) as { error: string }).error).toBeTruthy();
    }
  });

  it("limits each visitor to 120 requests a minute and says when to retry", async () => {
    session.ip = "198.51.100.23";
    await resetRateLimit("search:ip:198.51.100.23");
    for (let call = 0; call < 120; call += 1) {
      expect((await search("q=a&scope=categories")).status).toBe(200);
    }
    const refused = await search("q=a&scope=categories");
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(refused.headers.get("cache-control")).toBe("private, no-store");

    // Another visitor, and a signed-in user behind the same address, are counted separately.
    session.ip = "198.51.100.24";
    expect((await search("q=a&scope=categories")).status).toBe(200);
    session.ip = "198.51.100.23";
    session.viewer = { id: f.carol };
    expect((await search("q=a&scope=categories")).status).toBe(200);
  });
});
