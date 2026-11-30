/**
 * Password recovery. A reset token is a random secret e-mailed as a link; only its SHA-256 digest
 * is stored. Tokens expire after one hour and work once. Redeeming one sets the new password,
 * marks the e-mail address verified (the user proved they read it), and signs out every session
 * and revokes every other outstanding token of that user.
 */

import "server-only";

import { and, eq, gt, isNull } from "drizzle-orm";

import { db, passwordResetTokens, sessions, users } from "@/lib/db";
import { withWriteLock, writeTransaction } from "@/lib/db/write-lock";
import { passwordSchema } from "@/lib/domain/validators";

import { passwordResetEmail, sendMail, type MailTransport } from "./mailer";
import { hashPassword } from "./password";
import { generateSecretToken, isWellFormedToken, sha256Hex } from "./tokens";
import { findUserByEmail } from "./users";

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

/** Issues a reset token for a user and returns the raw token (for the e-mail link). */
export async function createPasswordResetToken(
  userId: string,
  now: Date = new Date(),
): Promise<string> {
  const token = generateSecretToken();
  await withWriteLock(() =>
    db.insert(passwordResetTokens).values({
      tokenHash: sha256Hex(token),
      userId,
      createdAt: now,
      expiresAt: new Date(now.getTime() + RESET_TOKEN_TTL_MS),
    }),
  );
  return token;
}

/**
 * Sends a reset link when an account with this address exists (and is not a seeded sample
 * account), and does nothing otherwise. The
 * caller must answer the same way in both cases (and should run this after responding, so timing
 * does not tell them apart either). Rate limiting is the caller's job.
 */
export async function requestPasswordReset(
  email: string,
  options: { now?: Date; transport?: MailTransport } = {},
): Promise<void> {
  const user = await findUserByEmail(email);
  // Seeded sample accounts (the editorial and shared demo accounts among them) have no password
  // by design; a reset link would let whoever reads the dev outbox take them over.
  if (!user || user.isSample) return;
  const token = await createPasswordResetToken(user.id, options.now);
  await sendMail(
    passwordResetEmail({
      to: user.email,
      displayName: user.displayName,
      token,
      expiresInMinutes: RESET_TOKEN_TTL_MS / 60_000,
    }),
    options.transport,
  );
}

/** Whether a reset link is still usable (for showing the form or an "expired" notice). */
export async function isPasswordResetTokenValid(
  token: string,
  now: Date = new Date(),
): Promise<boolean> {
  if (!isWellFormedToken(token)) return false;
  const [row] = await db
    .select({ userId: passwordResetTokens.userId })
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.tokenHash, sha256Hex(token)),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, now),
      ),
    )
    .limit(1);
  return Boolean(row);
}

export type ResetPasswordResult =
  | { ok: true; userId: string }
  | { ok: false; reason: "invalid_token" | "weak_password"; error: string };

const INVALID_TOKEN_MESSAGE = "This reset link is invalid or has expired. Request a new one.";

/** Redeems a reset token. Single-use even under concurrent submissions. */
export async function resetPassword(
  token: string,
  newPassword: string,
  now: Date = new Date(),
): Promise<ResetPasswordResult> {
  if (!isWellFormedToken(token)) {
    return { ok: false, reason: "invalid_token", error: INVALID_TOKEN_MESSAGE };
  }
  const password = passwordSchema.safeParse(newPassword);
  if (!password.success) {
    return { ok: false, reason: "weak_password", error: password.error.issues[0].message };
  }
  const passwordHash = await hashPassword(password.data);
  const tokenHash = sha256Hex(token);

  return writeTransaction(async (tx): Promise<ResetPasswordResult> => {
    const [claimed] = await tx
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, now),
        ),
      )
      .returning({ userId: passwordResetTokens.userId });
    if (!claimed) return { ok: false, reason: "invalid_token", error: INVALID_TOKEN_MESSAGE };

    const [user] = await tx
      .select({ emailVerifiedAt: users.emailVerifiedAt })
      .from(users)
      .where(eq(users.id, claimed.userId))
      .limit(1);
    await tx
      .update(users)
      .set({ passwordHash, emailVerifiedAt: user?.emailVerifiedAt ?? now })
      .where(eq(users.id, claimed.userId));
    await tx
      .update(passwordResetTokens)
      .set({ usedAt: now })
      .where(
        and(eq(passwordResetTokens.userId, claimed.userId), isNull(passwordResetTokens.usedAt)),
      );
    await tx.delete(sessions).where(eq(sessions.userId, claimed.userId));
    return { ok: true, userId: claimed.userId };
  });
}
