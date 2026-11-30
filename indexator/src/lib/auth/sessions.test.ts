import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { db, sessions } from "@/lib/db";
import { prepareDefaultTestDb } from "@/lib/db/testing";

import {
  createSession,
  deleteExpiredSessions,
  invalidateSession,
  invalidateUserSessions,
  SESSION_DURATION_MS,
  sessionIdFromToken,
  validateSessionToken,
} from "./sessions";
import { sha256Hex } from "./tokens";
import { createUser } from "./users";

const DAY = 24 * 60 * 60 * 1000;
let userId: string;

beforeAll(async () => {
  await prepareDefaultTestDb();
  const result = await createUser({
    email: "sessions@test.example",
    displayName: "Session Tester",
  });
  if (!result.ok) throw new Error(result.error);
  userId = result.user.id;
});

describe("sessions", () => {
  it("stores only the SHA-256 of a 256-bit token", async () => {
    const { token, session } = await createSession(userId, { userAgent: "vitest" });
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    expect(session.id).toBe(sha256Hex(token));
    const [row] = await db.select().from(sessions).where(eq(sessions.id, session.id));
    expect(row.userAgent).toBe("vitest");
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it("validates a fresh session without extending it", async () => {
    const now = new Date("2026-03-01T00:00:00Z");
    const { token } = await createSession(userId, { now });
    const result = await validateSessionToken(token, new Date(now.getTime() + DAY));
    expect(result?.user.id).toBe(userId);
    expect(result?.refreshed).toBe(false);
    expect(result?.session.expiresAt.getTime()).toBe(now.getTime() + SESSION_DURATION_MS);
  });

  it("slides the expiry once past the half-life", async () => {
    const now = new Date("2026-03-01T00:00:00Z");
    const { token } = await createSession(userId, { now });
    const later = new Date(now.getTime() + 16 * DAY);
    const result = await validateSessionToken(token, later);
    expect(result?.refreshed).toBe(true);
    expect(result?.session.expiresAt.getTime()).toBe(later.getTime() + SESSION_DURATION_MS);
    const [row] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.id, sessionIdFromToken(token)));
    expect(row.expiresAt.getTime()).toBe(later.getTime() + SESSION_DURATION_MS);
  });

  it("rejects and deletes an expired session", async () => {
    const now = new Date("2026-03-01T00:00:00Z");
    const { token, session } = await createSession(userId, { now });
    expect(await validateSessionToken(token, new Date(now.getTime() + 31 * DAY))).toBeNull();
    expect(await db.select().from(sessions).where(eq(sessions.id, session.id))).toHaveLength(0);
  });

  it("rejects unknown and malformed tokens", async () => {
    expect(await validateSessionToken("A".repeat(43))).toBeNull();
    expect(await validateSessionToken("")).toBeNull();
    expect(await validateSessionToken("not a token!")).toBeNull();
  });

  it("invalidates one session or all of a user's sessions", async () => {
    const a = await createSession(userId);
    const b = await createSession(userId);
    const c = await createSession(userId);
    await invalidateSession(a.session.id);
    expect(await validateSessionToken(a.token)).toBeNull();
    expect(await validateSessionToken(b.token)).not.toBeNull();

    await invalidateUserSessions(userId, { exceptSessionId: c.session.id });
    expect(await validateSessionToken(b.token)).toBeNull();
    expect(await validateSessionToken(c.token)).not.toBeNull();

    await invalidateUserSessions(userId);
    expect(await validateSessionToken(c.token)).toBeNull();
  });

  it("deletes expired sessions in bulk", async () => {
    await createSession(userId, { now: new Date("2020-01-01T00:00:00Z") });
    expect(await deleteExpiredSessions()).toBeGreaterThanOrEqual(1);
  });
});
