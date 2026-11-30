import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { rateLimit } from "@/lib/auth/rate-limit";
import { createSession, validateSessionToken } from "@/lib/auth/sessions";
import { createUser } from "@/lib/auth/users";

import { db } from "./client";
import { rateLimits } from "./schema";
import { prepareDefaultTestDb } from "./testing";
import { withWriteLock, writeTransaction } from "./write-lock";

beforeAll(() => prepareDefaultTestDb());

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("write lock", () => {
  it("runs tasks one after another, and a failed task does not block the next", async () => {
    const order: string[] = [];
    const slow = withWriteLock(async () => {
      order.push("slow:start");
      await tick();
      await tick();
      order.push("slow:end");
    });
    const failing = withWriteLock(async () => {
      order.push("failing");
      throw new Error("boom");
    });
    const last = withWriteLock(async () => {
      order.push("last");
      return 42;
    });
    await expect(failing).rejects.toThrow("boom");
    expect(await last).toBe(42);
    await slow;
    expect(order).toEqual(["slow:start", "slow:end", "failing", "last"]);
  });

  it("is re-entrant for the task that holds it, and only for that task", async () => {
    const order: string[] = [];
    let straggler: Promise<void> | undefined;
    const outer = withWriteLock(async () => {
      order.push("outer:start");
      // A helper that takes the lock itself must not wait for its own caller.
      await withWriteLock(async () => {
        order.push("nested");
      });
      // Started here but not awaited: once the task is over it has to queue like anyone else.
      straggler = tick()
        .then(tick)
        .then(() => withWriteLock(async () => void order.push("straggler")));
      order.push("outer:end");
    });
    const other = withWriteLock(async () => {
      order.push("other:start");
      await tick();
      await tick();
      await tick();
      order.push("other:end");
    });
    await Promise.all([outer, other]);
    await straggler;
    expect(order).toEqual([
      "outer:start",
      "nested",
      "outer:end",
      "other:start",
      "other:end",
      "straggler",
    ]);
  });

  it("makes a rate-limit hit wait for another request's open write transaction", async () => {
    const started = performance.now();
    const transaction = writeTransaction(async (tx) => {
      await tx.insert(rateLimits).values({ key: "lock:tx", windowStart: new Date(), count: 1 });
      await tick();
      await tick();
      await tx.delete(rateLimits).where(eq(rateLimits.key, "lock:tx"));
      return "committed";
    });
    // The other request arrives while that transaction is open (every server action starts with
    // a rate-limit hit). Unqueued, this blocked the event loop for the 5 s busy timeout and threw.
    await tick();
    const hit = await rateLimit("lock:hit", { limit: 5, windowSeconds: 60 });
    expect(hit.ok).toBe(true);
    expect(await transaction).toBe("committed");
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it("queues the writes of sign-in and session refresh behind an open transaction too", async () => {
    const created = await createUser({ email: "lock@test.example", displayName: "Lock Tester" });
    if (!created.ok) throw new Error(created.error);
    const { token, session } = await createSession(created.user.id);

    const started = performance.now();
    const transaction = writeTransaction(async (tx) => {
      await tx.insert(rateLimits).values({ key: "lock:tx2", windowStart: new Date(), count: 1 });
      await tick();
      await tick();
      await tx.delete(rateLimits).where(eq(rateLimits.key, "lock:tx2"));
    });
    await tick();
    // Past its half-life: validating the cookie extends the session (a write during a page render).
    const later = new Date(session.expiresAt.getTime() - 24 * 60 * 60 * 1000);
    const [validated, second] = await Promise.all([
      validateSessionToken(token, later),
      createSession(created.user.id),
    ]);
    await transaction;
    expect(validated?.refreshed).toBe(true);
    expect(second.session.userId).toBe(created.user.id);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(await db.select().from(rateLimits).where(eq(rateLimits.key, "lock:tx2"))).toEqual([]);
  });
});
