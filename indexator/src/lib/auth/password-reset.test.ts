import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { db, outboxEmails, passwordResetTokens, users } from "@/lib/db";
import { prepareDefaultTestDb } from "@/lib/db/testing";

import type { MailMessage, MailTransport } from "./mailer";
import { verifyPassword } from "./password";
import {
  createPasswordResetToken,
  isPasswordResetTokenValid,
  requestPasswordReset,
  resetPassword,
} from "./password-reset";
import { createSession, validateSessionToken } from "./sessions";
import { sha256Hex } from "./tokens";
import { createUser } from "./users";

let userId: string;

beforeAll(async () => {
  await prepareDefaultTestDb();
  const result = await createUser({
    email: "reset@test.example",
    displayName: "Reset Tester",
    password: "original password 1",
  });
  if (!result.ok) throw new Error(result.error);
  userId = result.user.id;
});

function captureTransport() {
  const sent: MailMessage[] = [];
  const transport: MailTransport = { name: "capture", send: async (m) => void sent.push(m) };
  return { sent, transport };
}

describe("password reset", () => {
  it("sends nothing for an unknown address and a link for a known one", async () => {
    const { sent, transport } = captureTransport();
    await requestPasswordReset("nobody@test.example", { transport });
    expect(sent).toHaveLength(0);

    await requestPasswordReset("RESET@test.example", { transport });
    expect(sent).toHaveLength(1);
    const match = sent[0].text.match(/\/reset-password\/([A-Za-z0-9_-]+)/);
    expect(match).not.toBeNull();
    expect(sent[0].html).toContain(match![1]);
    expect(await isPasswordResetTokenValid(match![1])).toBe(true);
    const [stored] = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, sha256Hex(match![1])));
    expect(stored.userId).toBe(userId);
  });

  it("writes to the dev outbox with the default transport", async () => {
    await requestPasswordReset("reset@test.example");
    const rows = await db
      .select()
      .from(outboxEmails)
      .where(eq(outboxEmails.toEmail, "reset@test.example"));
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[0].subject).toMatch(/reset/i);
  });

  it("is single-use, invalidates all sessions and every other outstanding token", async () => {
    const session = await createSession(userId);
    const token = await createPasswordResetToken(userId);
    const other = await createPasswordResetToken(userId);

    const result = await resetPassword(token, "brand new password 2");
    expect(result).toEqual({ ok: true, userId });
    expect(await validateSessionToken(session.token)).toBeNull();
    expect(await isPasswordResetTokenValid(other)).toBe(false);

    const [user] = await db.select().from(users).where(eq(users.id, userId));
    expect(await verifyPassword("brand new password 2", user.passwordHash!)).toBe(true);
    expect(user.emailVerifiedAt).not.toBeNull();

    const again = await resetPassword(token, "another password 3");
    expect(again.ok).toBe(false);
    expect(await resetPassword(other, "another password 3")).toMatchObject({
      ok: false,
      reason: "invalid_token",
    });
  });

  it("expires after one hour", async () => {
    const issued = new Date("2026-05-01T10:00:00Z");
    const token = await createPasswordResetToken(userId, issued);
    expect(await isPasswordResetTokenValid(token, new Date("2026-05-01T10:59:00Z"))).toBe(true);
    expect(await isPasswordResetTokenValid(token, new Date("2026-05-01T11:00:01Z"))).toBe(false);
    const result = await resetPassword(token, "late password 4", new Date("2026-05-01T11:00:01Z"));
    expect(result).toMatchObject({ ok: false, reason: "invalid_token" });
  });

  it("enforces the password policy and rejects garbage tokens", async () => {
    const token = await createPasswordResetToken(userId);
    expect(await resetPassword(token, "short")).toMatchObject({
      ok: false,
      reason: "weak_password",
    });
    expect(await isPasswordResetTokenValid(token)).toBe(true);
    expect(await resetPassword("../../etc", "valid password 5")).toMatchObject({
      ok: false,
      reason: "invalid_token",
    });
  });

  it("allows only one of two concurrent redemptions", async () => {
    const token = await createPasswordResetToken(userId);
    const results = await Promise.all([
      resetPassword(token, "concurrent one 6"),
      resetPassword(token, "concurrent two 7"),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("never issues a reset link for a seeded sample account", async () => {
    await db.insert(users).values({
      email: "sample@samples.indexator.example",
      username: "sample_reset",
      displayName: "Sample Account",
      isSample: true,
    });
    const { sent, transport } = captureTransport();
    await requestPasswordReset("sample@samples.indexator.example", { transport });
    expect(sent).toHaveLength(0);
    const [sample] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, "sample_reset"));
    const tokens = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, sample.id));
    expect(tokens).toHaveLength(0);
  });
});
