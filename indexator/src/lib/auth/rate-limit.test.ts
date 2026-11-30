import { beforeAll, describe, expect, it } from "vitest";

import { prepareDefaultTestDb } from "@/lib/db/testing";

import { hashedKey, pruneRateLimits, rateLimit, resetRateLimit } from "./rate-limit";

beforeAll(() => prepareDefaultTestDb());

describe("rateLimit", () => {
  it("allows `limit` hits per fixed window, then refuses until the window ends", async () => {
    const start = new Date("2026-01-01T00:00:00Z");
    const at = (seconds: number) => new Date(start.getTime() + seconds * 1000);
    const options = { limit: 3, windowSeconds: 60 };

    const results = [];
    for (let i = 0; i < 4; i += 1)
      results.push(await rateLimit("t:window", { ...options, now: at(i) }));
    expect(results.map((r) => r.ok)).toEqual([true, true, true, false]);
    expect(results.map((r) => r.remaining)).toEqual([2, 1, 0, 0]);
    expect(results[3].resetAt.toISOString()).toBe(at(60).toISOString());
    expect(results[3].retryAfterSeconds).toBe(57);

    expect((await rateLimit("t:window", { ...options, now: at(59) })).ok).toBe(false);
    const fresh = await rateLimit("t:window", { ...options, now: at(60) });
    expect(fresh.ok).toBe(true);
    expect(fresh.remaining).toBe(2);
    expect(fresh.resetAt.toISOString()).toBe(at(120).toISOString());
  });

  it("keeps keys independent and can be reset", async () => {
    const now = new Date("2026-01-02T00:00:00Z");
    expect((await rateLimit("t:a", { limit: 1, windowSeconds: 60, now })).ok).toBe(true);
    expect((await rateLimit("t:a", { limit: 1, windowSeconds: 60, now })).ok).toBe(false);
    expect((await rateLimit("t:b", { limit: 1, windowSeconds: 60, now })).ok).toBe(true);
    await resetRateLimit("t:a");
    expect((await rateLimit("t:a", { limit: 1, windowSeconds: 60, now })).ok).toBe(true);
  });

  it("counts concurrent hits atomically", async () => {
    const now = new Date("2026-01-03T00:00:00Z");
    const results = await Promise.all(
      Array.from({ length: 10 }, () => rateLimit("t:burst", { limit: 5, windowSeconds: 60, now })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(5);
  });

  it("prunes old windows and hashes personal keys", async () => {
    await rateLimit("t:old", {
      limit: 1,
      windowSeconds: 60,
      now: new Date("2020-01-01T00:00:00Z"),
    });
    expect(await pruneRateLimits(new Date("2021-01-01T00:00:00Z"))).toBeGreaterThanOrEqual(1);
    const key = hashedKey("sign-in:email", " Someone@Example.com ");
    expect(key).toBe(hashedKey("sign-in:email", "someone@example.com"));
    expect(key).not.toContain("example");
  });
});
