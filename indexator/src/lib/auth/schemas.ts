/**
 * Zod schemas of the auth forms. Shared by client forms (instant feedback) and the server actions
 * (the authoritative check). Built from the field validators in `@/lib/domain/validators`.
 */

import { z } from "zod";

import { CATEGORY_SLUGS } from "../domain/categories";
import {
  bioSchema,
  displayNameSchema,
  emailSchema,
  indexColorSchema,
  LIMITS,
  newUsernameSchema,
  passwordSchema,
  usernameSchema,
} from "../domain/validators";

/** Checkbox / switch values as submitted by HTML forms ("on", "true") or by code (boolean). */
const formBoolean = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((value) => value === true || value === "on" || value === "true" || value === "1");

/** Optional text field: a blank value counts as missing. */
const optionalText = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    schema.optional(),
  );

/** A sign-in attempt: no password policy (older passwords need not match today's). */
const signInPasswordSchema = z
  .string()
  .min(1, "Enter your password.")
  .max(LIMITS.passwordMax, "Incorrect email or password.");

export const signInSchema = z.object({
  email: emailSchema,
  password: signInPasswordSchema,
  next: z.string().optional(),
});

export const signUpSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
  /** Optional: a free username is suggested from the display name when left blank. */
  username: optionalText(newUsernameSchema),
  next: z.string().optional(),
});

export const requestPasswordResetSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, "This reset link is invalid or has expired."),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    error: "The passwords do not match.",
  });

export const changePasswordSchema = z
  .object({
    currentPassword: optionalText(signInPasswordSchema),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    path: ["confirmPassword"],
    error: "The passwords do not match.",
  });

export const profileUpdateSchema = z.object({
  displayName: displayNameSchema,
  /**
   * Format only: whether a *new* name is reserved or taken is decided by the server, because an
   * account may keep a reserved name it already has (the seeded `demo` and `indexator` accounts).
   */
  username: usernameSchema,
  bio: bioSchema.default(""),
  avatarColor: indexColorSchema,
  isPrivate: formBoolean,
});

export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;

export const interestsSchema = z
  .array(z.enum(CATEGORY_SLUGS, { error: "Choose from the listed categories." }))
  .max(CATEGORY_SLUGS.length)
  .transform((values) => [...new Set(values)]);

export const completeOnboardingSchema = z.object({
  interests: interestsSchema.default([]),
  next: z.string().optional(),
});

/** Settings → Preferences: the full new list of interests. */
export const updateInterestsSchema = z.strictObject({ interests: interestsSchema });

export const deleteAccountSchema = z.object({
  /** Required when the account has a password. */
  password: optionalText(signInPasswordSchema),
  /** Required (the username, typed out) when the account has no password. */
  confirmation: optionalText(z.string().trim().toLowerCase()),
});

/** Collects zod issues into `{ field: [messages] }` for forms. */
export function fieldErrorsFrom(error: z.ZodError): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "form";
    (result[key] ??= []).push(issue.message);
  }
  return result;
}
