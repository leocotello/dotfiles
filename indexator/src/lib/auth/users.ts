/**
 * Account service: creating users, usernames, profile / preferences / onboarding updates,
 * password changes and account deletion. Pure service code (no Next.js APIs) — server actions in
 * `./actions.ts` add the session, validation and redirects around it.
 */

import "server-only";

import { eq, inArray } from "drizzle-orm";

import { db, users, type DbExecutor, type User } from "@/lib/db";
import type { CategorySlug } from "@/lib/domain/categories";
import { colorFromSeed } from "@/lib/domain/colors";
import {
  mergePreferences,
  resolvePreferences,
  type UserPreferences,
  type UserPreferencesPatch,
} from "@/lib/domain/preferences";
import {
  displayNameSchema,
  emailSchema,
  isReservedUsername,
  LIMITS,
  newUsernameSchema,
  passwordSchema,
  USERNAME_PATTERN,
} from "@/lib/domain/validators";

import { burnPasswordCheck, hashPassword, needsRehash, verifyPassword } from "./password";
import type { ProfileUpdate } from "./schemas";
import { invalidateUserSessions } from "./sessions";
import type { SessionUser } from "./types";

/** The app's view of a user row (no secrets). */
export function toSessionUser(user: User): SessionUser {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    displayName: user.displayName,
    bio: user.bio.trim() === "" ? null : user.bio,
    avatarColor: user.avatarColor,
    avatarUrl: user.avatarUrl,
    plan: user.plan,
    isEditorial: user.isEditorial,
    isPrivate: user.isPrivate,
    interests: user.interests,
    preferences: resolvePreferences(user.preferences),
    onboardedAt: user.onboardedAt,
    hasPassword: user.passwordHash !== null,
  };
}

export async function findUserById(id: string): Promise<User | null> {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return row ?? null;
}

export async function findUserByEmail(
  email: string,
  executor: DbExecutor = db,
): Promise<User | null> {
  const [row] = await executor
    .select()
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()))
    .limit(1);
  return row ?? null;
}

export async function findUserByUsername(username: string): Promise<User | null> {
  const [row] = await db
    .select()
    .from(users)
    .where(eq(users.username, username.trim().toLowerCase()))
    .limit(1);
  return row ?? null;
}

/* ---------------------------------- usernames ---------------------------------- */

function usernameBase(seed: string): string {
  const source = seed.includes("@") ? seed.slice(0, seed.indexOf("@")) : seed;
  const base = source
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, LIMITS.usernameMax)
    .replace(/_+$/g, "");
  return base.length >= LIMITS.usernameMin ? base : `${base}${base ? "_" : ""}user`;
}

function withSuffix(base: string, suffix: string): string {
  return `${base.slice(0, LIMITS.usernameMax - suffix.length)}${suffix}`;
}

/**
 * A free, valid, non-reserved username derived from an e-mail address or a display name
 * ("Marina Alves" → `marina_alves`, then `marina_alves2`, …).
 */
export async function suggestUsername(seed: string, executor: DbExecutor = db): Promise<string> {
  const base = usernameBase(seed);
  const candidates = [
    base,
    ...Array.from({ length: 19 }, (_, i) => withSuffix(base, String(i + 2))),
  ].filter((candidate) => USERNAME_PATTERN.test(candidate) && !isReservedUsername(candidate));
  const taken = new Set(
    (
      await executor
        .select({ username: users.username })
        .from(users)
        .where(inArray(users.username, candidates))
    ).map((row) => row.username),
  );
  const free = candidates.find((candidate) => !taken.has(candidate));
  if (free) return free;

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const random = withSuffix(base, `_${Math.floor(1000 + Math.random() * 9000)}`);
    if (!(await isUsernameTaken(random, executor))) return random;
  }
  throw new Error("Could not find a free username.");
}

async function isUsernameTaken(
  username: string,
  executor: DbExecutor = db,
  exceptUserId?: string,
): Promise<boolean> {
  const [row] = await executor
    .select({ id: users.id })
    .from(users)
    .where(eq(users.username, username))
    .limit(1);
  return Boolean(row && row.id !== exceptUserId);
}

export type UsernameAvailability =
  { available: true; username: string } | { available: false; username: string; reason: string };

/** Whether someone (optionally: other than `exceptUserId`) could claim this username. */
export async function checkUsernameAvailability(
  input: string,
  options: { exceptUserId?: string } = {},
): Promise<UsernameAvailability> {
  const parsed = newUsernameSchema.safeParse(input);
  const username = typeof input === "string" ? input.trim().toLowerCase() : "";
  if (!parsed.success) {
    return { available: false, username, reason: parsed.error.issues[0]?.message ?? "Invalid." };
  }
  if (await isUsernameTaken(parsed.data, db, options.exceptUserId)) {
    return { available: false, username: parsed.data, reason: "This username is already taken." };
  }
  return { available: true, username: parsed.data };
}

/* ----------------------------------- create ------------------------------------ */

export interface CreateUserInput {
  email: string;
  displayName: string;
  /** Suggested from the display name / e-mail when omitted. */
  username?: string;
  /** Omit for OAuth-only accounts. Must satisfy the password policy. */
  password?: string;
  /** Set for addresses a provider has verified (OAuth). */
  emailVerified?: boolean;
  avatarUrl?: string | null;
}

export type CreateUserResult =
  | { ok: true; user: User }
  | { ok: false; field: "email" | "username" | "displayName" | "password"; error: string };

function uniqueViolation(error: unknown): "email" | "username" | null {
  for (let current: unknown = error; current; current = (current as { cause?: unknown }).cause) {
    const message = current instanceof Error ? current.message : String(current);
    if (message.includes("UNIQUE constraint failed: users.email")) return "email";
    if (message.includes("UNIQUE constraint failed: users.username")) return "username";
    if (!(current instanceof Error)) break;
  }
  return null;
}

/**
 * Creates an account. The e-mail address is stored lower-case and must be unused; the username
 * is validated and must be unused (or is suggested). Concurrent duplicates are caught by the
 * unique indexes and reported the same way.
 */
export async function createUser(
  input: CreateUserInput,
  executor: DbExecutor = db,
): Promise<CreateUserResult> {
  const email = emailSchema.safeParse(input.email);
  if (!email.success) return { ok: false, field: "email", error: email.error.issues[0].message };
  const displayName = displayNameSchema.safeParse(input.displayName);
  if (!displayName.success) {
    return { ok: false, field: "displayName", error: displayName.error.issues[0].message };
  }
  let passwordHash: string | null = null;
  if (input.password !== undefined) {
    const password = passwordSchema.safeParse(input.password);
    if (!password.success) {
      return { ok: false, field: "password", error: password.error.issues[0].message };
    }
    passwordHash = await hashPassword(password.data);
  }

  if (await findUserByEmail(email.data, executor)) {
    return { ok: false, field: "email", error: "An account with these details cannot be created." };
  }

  let username: string;
  if (input.username !== undefined) {
    const parsed = newUsernameSchema.safeParse(input.username);
    if (!parsed.success) {
      return { ok: false, field: "username", error: parsed.error.issues[0].message };
    }
    if (await isUsernameTaken(parsed.data, executor)) {
      return { ok: false, field: "username", error: "This username is already taken." };
    }
    username = parsed.data;
  } else {
    username = await suggestUsername(displayName.data || email.data, executor);
  }

  try {
    const [user] = await executor
      .insert(users)
      .values({
        email: email.data,
        username,
        displayName: displayName.data,
        passwordHash,
        emailVerifiedAt: input.emailVerified ? new Date() : null,
        avatarUrl: input.avatarUrl ?? null,
        avatarColor: colorFromSeed(username),
      })
      .returning();
    return { ok: true, user };
  } catch (error) {
    const field = uniqueViolation(error);
    if (field === "email") {
      return { ok: false, field, error: "An account with these details cannot be created." };
    }
    if (field === "username") {
      return { ok: false, field, error: "This username is already taken." };
    }
    throw error;
  }
}

/* --------------------------------- credentials --------------------------------- */

/**
 * Checks e-mail + password. Returns the user, or `null` for every kind of failure (unknown
 * address, OAuth-only account, wrong password) after the same amount of work. Upgrades the stored
 * hash when its parameters are outdated.
 */
export async function authenticateWithPassword(
  email: string,
  password: string,
): Promise<User | null> {
  const user = await findUserByEmail(email);
  if (!user?.passwordHash) {
    await burnPasswordCheck(password);
    return null;
  }
  if (!(await verifyPassword(password, user.passwordHash))) return null;
  if (needsRehash(user.passwordHash)) {
    const passwordHash = await hashPassword(password);
    await db.update(users).set({ passwordHash }).where(eq(users.id, user.id));
    return { ...user, passwordHash };
  }
  return user;
}

export type ServiceResult<T extends object = object> =
  ({ ok: true } & T) | { ok: false; error: string; field?: string };

/**
 * Sets a new password. When the account already has one, `currentPassword` must match. Every
 * other session of the user is signed out (`keepSessionId` survives).
 */
export async function changePassword(
  userId: string,
  input: { currentPassword?: string; newPassword: string; keepSessionId?: string },
): Promise<ServiceResult> {
  const user = await findUserById(userId);
  if (!user) return { ok: false, error: "Your account could not be found." };
  if (user.passwordHash) {
    if (
      !input.currentPassword ||
      !(await verifyPassword(input.currentPassword, user.passwordHash))
    ) {
      return { ok: false, field: "currentPassword", error: "Your current password is incorrect." };
    }
  }
  const parsed = passwordSchema.safeParse(input.newPassword);
  if (!parsed.success) {
    return { ok: false, field: "newPassword", error: parsed.error.issues[0].message };
  }
  const passwordHash = await hashPassword(parsed.data);
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, userId));
    await invalidateUserSessions(userId, { exceptSessionId: input.keepSessionId, executor: tx });
  });
  return { ok: true };
}

/* ----------------------------------- profile ----------------------------------- */

/** Updates the public profile. The username must be free (the user's own current one is fine). */
export async function updateProfile(
  userId: string,
  input: ProfileUpdate,
): Promise<ServiceResult<{ user: User }>> {
  if (await isUsernameTaken(input.username, db, userId)) {
    return { ok: false, field: "username", error: "This username is already taken." };
  }
  try {
    const [user] = await db
      .update(users)
      .set({
        displayName: input.displayName,
        username: input.username,
        bio: input.bio,
        avatarColor: input.avatarColor,
        isPrivate: input.isPrivate,
      })
      .where(eq(users.id, userId))
      .returning();
    if (!user) return { ok: false, error: "Your account could not be found." };
    return { ok: true, user };
  } catch (error) {
    if (uniqueViolation(error) === "username") {
      return { ok: false, field: "username", error: "This username is already taken." };
    }
    throw error;
  }
}

/** Applies a validated preferences patch and returns the complete new preferences. */
export async function updatePreferences(
  userId: string,
  patch: UserPreferencesPatch,
): Promise<UserPreferences | null> {
  const user = await findUserById(userId);
  if (!user) return null;
  const preferences = mergePreferences(user.preferences, patch);
  await db.update(users).set({ preferences }).where(eq(users.id, userId));
  return preferences;
}

/** Replaces the user's interests (category slugs). */
export async function setInterests(userId: string, interests: CategorySlug[]): Promise<void> {
  await db
    .update(users)
    .set({ interests: [...new Set(interests)] })
    .where(eq(users.id, userId));
}

/** Saves the onboarding choices and marks onboarding done (skipping counts as done). */
export async function completeOnboarding(
  userId: string,
  interests: CategorySlug[],
  now: Date = new Date(),
): Promise<void> {
  const user = await findUserById(userId);
  if (!user) return;
  await db
    .update(users)
    .set({ interests: [...new Set(interests)], onboardedAt: user.onboardedAt ?? now })
    .where(eq(users.id, userId));
}

/* ----------------------------------- delete ------------------------------------ */

/**
 * Permanently deletes an account, confirmed by the password (or, for OAuth-only accounts, by
 * typing the username). Foreign keys cascade: sessions, indices, follows, comments, collections
 * and notifications go with it; indices other people forked from the user's indices keep working
 * with `forkedFromId` cleared (attribution removed).
 */
export async function deleteAccount(
  userId: string,
  confirm: { password?: string; confirmation?: string },
): Promise<ServiceResult> {
  const user = await findUserById(userId);
  if (!user) return { ok: false, error: "Your account could not be found." };
  if (user.passwordHash) {
    if (!confirm.password || !(await verifyPassword(confirm.password, user.passwordHash))) {
      return { ok: false, field: "password", error: "Your password is incorrect." };
    }
  } else if (confirm.confirmation?.trim().toLowerCase() !== user.username) {
    return {
      ok: false,
      field: "confirmation",
      error: `Type your username (${user.username}) to confirm.`,
    };
  }
  await db.delete(users).where(eq(users.id, userId));
  return { ok: true };
}
