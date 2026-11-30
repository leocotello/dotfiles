"use server";

/**
 * Auth server actions. Form actions take `(previousState, formData)` for `useActionState` and
 * return `ActionResult` (`{ ok: true, … } | { ok: false, error, fieldErrors? }`); those whose
 * natural outcome is a new page redirect on success instead (to a sanitised `next` path).
 *
 * Failure messages never reveal whether an e-mail address is registered.
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { env } from "@/lib/config/env";
import type { CategorySlug } from "@/lib/domain/categories";
import { userPreferencesPatchSchema, type UserPreferences } from "@/lib/domain/preferences";

import {
  deleteSessionCookie,
  getClientIp,
  getUserAgent,
  readSessionToken,
  setSessionCookie,
  setThemeCookie,
} from "./cookies";
import { getCurrentSession } from "./current-user";
import { findDemoUser } from "./demo";
import { requestPasswordReset, resetPassword } from "./password-reset";
import { hashedKey, rateLimit, rateLimitMessage, resetRateLimit } from "./rate-limit";
import { onboardingPath, safeRedirectPath } from "./redirect";
import {
  changePasswordSchema,
  completeOnboardingSchema,
  deleteAccountSchema,
  fieldErrorsFrom,
  profileUpdateSchema,
  requestPasswordResetSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
  updateInterestsSchema,
} from "./schemas";
import { createSession, invalidateSession, sessionIdFromToken } from "./sessions";
import type { ActionResult, SessionUser } from "./types";
import {
  authenticateWithPassword,
  changePassword,
  checkUsernameAvailability,
  completeOnboarding,
  createUser,
  deleteAccount,
  findUserById,
  setInterests,
  toSessionUser,
  updatePreferences,
  updateProfile,
} from "./users";

const MINUTE = 60;
const HOUR = 60 * MINUTE;

const SIGN_IN_FAILED = "Incorrect email or password.";
const RESET_REQUESTED =
  "If an account exists for that address, we have sent a link to reset its password. It is valid for one hour.";

function formObject(formData: FormData, keys: readonly string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const key of keys) {
    const value = formData.get(key);
    if (typeof value === "string") result[key] = value;
  }
  return result;
}

function invalid(fieldErrors: Record<string, string[]>): ActionResult<never> {
  return { ok: false, error: "Please check the highlighted fields.", fieldErrors };
}

async function startSession(userId: string): Promise<void> {
  const { token, session } = await createSession(userId, { userAgent: await getUserAgent() });
  await setSessionCookie(token, session.expiresAt);
  const user = await findUserById(userId);
  if (user) await setThemeCookie(user.preferences);
}

async function limitByIp(action: string, limit: number, windowSeconds: number) {
  // Automated end-to-end runs sign up and sign in far more often than a person on one IP would.
  if (env.AUTH_IP_RATE_LIMITS === false) {
    return { ok: true, remaining: limit, resetAt: new Date(), retryAfterSeconds: 0 };
  }
  return rateLimit(`${action}:ip:${await getClientIp()}`, { limit, windowSeconds });
}

const NOT_SIGNED_IN: ActionResult<never> = { ok: false, error: "Please sign in to continue." };

/* ----------------------------------- sign in ----------------------------------- */

/** Fields: `email`, `password`, `next`. Redirects to `next` on success. */
export async function signInAction(_previous: unknown, formData: FormData): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(formObject(formData, ["email", "password", "next"]));
  if (!parsed.success) return invalid(fieldErrorsFrom(parsed.error));
  const { email, password, next } = parsed.data;

  const ipLimit = await limitByIp("sign-in", 30, 15 * MINUTE);
  if (!ipLimit.ok) return { ok: false, error: rateLimitMessage(ipLimit) };
  const emailKey = hashedKey("sign-in:email", email);
  const emailLimit = await rateLimit(emailKey, { limit: 8, windowSeconds: 15 * MINUTE });
  if (!emailLimit.ok) return { ok: false, error: rateLimitMessage(emailLimit) };

  const user = await authenticateWithPassword(email, password);
  if (!user) return { ok: false, error: SIGN_IN_FAILED };

  await resetRateLimit(emailKey);
  await startSession(user.id);
  redirect(safeRedirectPath(next, "/"));
}

/** Fields: `email`, `password`, `displayName`, optional `username`, `next`. Redirects to onboarding. */
export async function signUpAction(_previous: unknown, formData: FormData): Promise<ActionResult> {
  const parsed = signUpSchema.safeParse(
    formObject(formData, ["email", "password", "displayName", "username", "next"]),
  );
  if (!parsed.success) return invalid(fieldErrorsFrom(parsed.error));

  const limit = await limitByIp("sign-up", 10, HOUR);
  if (!limit.ok) return { ok: false, error: rateLimitMessage(limit) };

  const { next, ...input } = parsed.data;
  const result = await createUser(input);
  if (!result.ok) {
    if (result.field === "email") {
      return {
        ok: false,
        error:
          "We could not create an account with these details. If you already have one, sign in or reset your password.",
      };
    }
    return invalid({ [result.field]: [result.error] });
  }

  await startSession(result.user.id);
  redirect(onboardingPath(next));
}

/** Ends the current session and returns to the home page. Usable directly as `<form action>`. */
export async function signOutAction(): Promise<void> {
  const token = await readSessionToken();
  if (token) await invalidateSession(sessionIdFromToken(token));
  await deleteSessionCookie();
  redirect("/");
}

/** Signs in as the seeded "demo" account when `ENABLE_DEMO_LOGIN` is on. Field: `next`. */
export async function demoSignInAction(
  _previous?: unknown,
  formData?: FormData,
): Promise<ActionResult> {
  const limit = await limitByIp("demo-sign-in", 30, 15 * MINUTE);
  if (!limit.ok) return { ok: false, error: rateLimitMessage(limit) };
  const user = await findDemoUser();
  if (!user) return { ok: false, error: "The demo account is not available right now." };
  await startSession(user.id);
  redirect(safeRedirectPath(formData?.get("next"), "/"));
}

/* ------------------------------- password recovery ------------------------------ */

/** Field: `email`. Always answers the same way, whether or not the account exists. */
export async function requestPasswordResetAction(
  _previous: unknown,
  formData: FormData,
): Promise<ActionResult<{ message: string }>> {
  const parsed = requestPasswordResetSchema.safeParse(formObject(formData, ["email"]));
  if (!parsed.success) return invalid(fieldErrorsFrom(parsed.error));

  const ipLimit = await limitByIp("password-reset", 10, HOUR);
  if (!ipLimit.ok) return { ok: false, error: rateLimitMessage(ipLimit) };

  const email = parsed.data.email;
  const emailLimit = await rateLimit(hashedKey("password-reset:email", email), {
    limit: 3,
    windowSeconds: HOUR,
  });
  if (emailLimit.ok) {
    // After the response, so the reply takes equally long for known and unknown addresses.
    after(async () => {
      try {
        await requestPasswordReset(email);
      } catch (error) {
        console.error("[auth] Sending a password-reset e-mail failed:", error);
      }
    });
  }
  return { ok: true, message: RESET_REQUESTED };
}

/** Fields: `token`, `password`, `confirmPassword`. Signs in and redirects home on success. */
export async function resetPasswordAction(
  _previous: unknown,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = resetPasswordSchema.safeParse(
    formObject(formData, ["token", "password", "confirmPassword"]),
  );
  if (!parsed.success) return invalid(fieldErrorsFrom(parsed.error));

  const limit = await limitByIp("password-reset-submit", 20, HOUR);
  if (!limit.ok) return { ok: false, error: rateLimitMessage(limit) };

  const result = await resetPassword(parsed.data.token, parsed.data.password);
  if (!result.ok) {
    return result.reason === "weak_password"
      ? invalid({ password: [result.error] })
      : { ok: false, error: result.error };
  }
  await startSession(result.userId);
  redirect("/");
}

/* ----------------------------------- account ----------------------------------- */

/**
 * Fields: `currentPassword` (required when the account has a password), `newPassword`,
 * `confirmPassword`. Signs out every other session.
 */
export async function changePasswordAction(
  _previous: unknown,
  formData: FormData,
): Promise<ActionResult> {
  const current = await getCurrentSession();
  if (!current) return NOT_SIGNED_IN;
  const parsed = changePasswordSchema.safeParse(
    formObject(formData, ["currentPassword", "newPassword", "confirmPassword"]),
  );
  if (!parsed.success) return invalid(fieldErrorsFrom(parsed.error));

  const limit = await rateLimit(`change-password:${current.user.id}`, {
    limit: 10,
    windowSeconds: HOUR,
  });
  if (!limit.ok) return { ok: false, error: rateLimitMessage(limit) };

  const result = await changePassword(current.user.id, {
    currentPassword: parsed.data.currentPassword,
    newPassword: parsed.data.newPassword,
    keepSessionId: current.session.id,
  });
  if (!result.ok) {
    return result.field ? invalid({ [result.field]: [result.error] }) : result;
  }
  return { ok: true };
}

/** Fields: `displayName`, `username`, `bio`, `avatarColor`, `isPrivate` (checkbox). */
export async function updateProfileAction(
  _previous: unknown,
  formData: FormData,
): Promise<ActionResult<{ user: SessionUser }>> {
  const current = await getCurrentSession();
  if (!current) return NOT_SIGNED_IN;
  const parsed = profileUpdateSchema.safeParse(
    formObject(formData, ["displayName", "username", "bio", "avatarColor", "isPrivate"]),
  );
  if (!parsed.success) return invalid(fieldErrorsFrom(parsed.error));

  const limit = await rateLimit(`update-profile:${current.user.id}`, {
    limit: 30,
    windowSeconds: HOUR,
  });
  if (!limit.ok) return { ok: false, error: rateLimitMessage(limit) };

  const result = await updateProfile(current.user.id, parsed.data);
  if (!result.ok) {
    return result.field ? invalid({ [result.field]: [result.error] }) : result;
  }
  revalidatePath(`/u/${current.user.username}`);
  if (result.user.username !== current.user.username) revalidatePath(`/u/${result.user.username}`);
  return { ok: true, user: toSessionUser(result.user) };
}

/**
 * Partial preferences update, called from code (toggles apply immediately):
 * `updatePreferencesAction({ theme: "dark" })`, `({ notifications: { index_liked: false } })`.
 */
export async function updatePreferencesAction(
  patch: unknown,
): Promise<ActionResult<{ preferences: UserPreferences }>> {
  const current = await getCurrentSession();
  if (!current) return NOT_SIGNED_IN;
  const parsed = userPreferencesPatchSchema.safeParse(patch);
  if (!parsed.success) return invalid(fieldErrorsFrom(parsed.error));
  const preferences = await updatePreferences(current.user.id, parsed.data);
  if (!preferences) return { ok: false, error: "Your account could not be found." };
  return { ok: true, preferences };
}

/**
 * Replaces the interests (category slugs) from Settings, without the onboarding redirect:
 * `updateInterestsAction({ interests: ["technology", "energy"] })`.
 */
export async function updateInterestsAction(
  input: unknown,
): Promise<ActionResult<{ interests: CategorySlug[] }>> {
  const current = await getCurrentSession();
  if (!current) return NOT_SIGNED_IN;
  const parsed = updateInterestsSchema.safeParse(input);
  if (!parsed.success) return invalid(fieldErrorsFrom(parsed.error));
  await setInterests(current.user.id, parsed.data.interests);
  return { ok: true, interests: parsed.data.interests };
}

/**
 * Saves the onboarding interests (an empty list = skipped) and redirects to `next`:
 * `completeOnboardingAction({ interests: ["technology", "energy"], next: "/explore" })`.
 */
export async function completeOnboardingAction(input: unknown): Promise<ActionResult> {
  const current = await getCurrentSession();
  if (!current) return NOT_SIGNED_IN;
  const parsed = completeOnboardingSchema.safeParse(input);
  if (!parsed.success) return invalid(fieldErrorsFrom(parsed.error));
  await completeOnboarding(current.user.id, parsed.data.interests);
  redirect(safeRedirectPath(parsed.data.next, "/"));
}

/**
 * Fields: `password` (accounts with a password) or `confirmation` = the username (OAuth-only
 * accounts). Deletes the account, clears the cookie and redirects home.
 */
export async function deleteAccountAction(
  _previous: unknown,
  formData: FormData,
): Promise<ActionResult> {
  const current = await getCurrentSession();
  if (!current) return NOT_SIGNED_IN;
  const parsed = deleteAccountSchema.safeParse(formObject(formData, ["password", "confirmation"]));
  if (!parsed.success) return invalid(fieldErrorsFrom(parsed.error));

  const limit = await rateLimit(`delete-account:${current.user.id}`, {
    limit: 5,
    windowSeconds: HOUR,
  });
  if (!limit.ok) return { ok: false, error: rateLimitMessage(limit) };

  const result = await deleteAccount(current.user.id, parsed.data);
  if (!result.ok) {
    return result.field ? invalid({ [result.field]: [result.error] }) : result;
  }
  await deleteSessionCookie();
  revalidatePath("/", "layout");
  redirect("/");
}

/**
 * Live availability check for the username field: `checkUsernameAvailabilityAction("marina")`.
 * The signed-in user's own current username counts as available.
 */
export async function checkUsernameAvailabilityAction(
  username: unknown,
): Promise<ActionResult<{ available: boolean; username: string; reason?: string }>> {
  if (typeof username !== "string") return { ok: false, error: "Enter a username." };
  const limit = await limitByIp("username-check", 120, MINUTE);
  if (!limit.ok) return { ok: false, error: rateLimitMessage(limit) };
  const current = await getCurrentSession();
  const result = await checkUsernameAvailability(username, { exceptUserId: current?.user.id });
  return result.available
    ? { ok: true, available: true, username: result.username }
    : { ok: true, available: false, username: result.username, reason: result.reason };
}
