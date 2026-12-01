/**
 * Authentication and accounts (server-only).
 *
 *   import { getCurrentUser, requireUser, getViewer } from "@/lib/auth";
 *
 * Request helpers (read the session cookie: call them inside a `<Suspense>` boundary):
 * - `getCurrentUser()`  — `SessionUser | null`, memoised per request
 * - `requireUser(next?)` — `SessionUser`, or redirect to `/sign-in?next=<safe path>`
 * - `getViewer()`       — `{ id } | null`, what access-controlled services take
 *
 * Server actions (forms, `useActionState`) are in `@/lib/auth/actions`; client-safe pieces are in
 * `@/lib/auth/types` (types), `@/lib/auth/schemas` (form zod schemas) and `@/lib/auth/redirect`
 * (`safeRedirectPath`, `signInPath`).
 *
 * Also exported for other modules:
 * - `rateLimit(key, { limit, windowSeconds })` — DB-backed fixed-window limiter (comments, …)
 * - `getEnabledOAuthProviders()` — sign-in buttons to show; `isDemoLoginEnabled()`
 * - `listOutboxEmails()`, `devToolsEnabled()` — for the dev mailbox page
 * - `isPasswordResetTokenValid(token)` — for the reset link handler (`/reset-password/<token>`,
 *   which moves the token into an httpOnly cookie) and the form at `/reset-password`
 * - `checkUsernameAvailability`, `suggestUsername`, `findUserByUsername`, `toSessionUser`
 */

import "server-only";

export { getCurrentSession, getCurrentUser, getViewer, requireUser } from "./current-user";
export { findDemoUser, isDemoLoginEnabled } from "./demo";
export {
  devToolsEnabled,
  listOutboxEmails,
  sendMail,
  type MailMessage,
  type MailTransport,
} from "./mailer";
export {
  getEnabledOAuthProviders,
  isOAuthProviderEnabled,
  listLinkedOAuthProviders,
  oauthCallbackUrl,
} from "./oauth";
export { isPasswordResetTokenValid, RESET_TOKEN_TTL_MS } from "./password-reset";
export {
  hashedKey,
  pruneRateLimits,
  rateLimit,
  rateLimitMessage,
  resetRateLimit,
  type RateLimitOptions,
  type RateLimitResult,
} from "./rate-limit";
export { safeRedirectPath, signInPath } from "./redirect";
export {
  deleteExpiredSessions,
  invalidateSession,
  invalidateUserSessions,
  SESSION_DURATION_MS,
} from "./sessions";
export type {
  ActionResult,
  FieldErrors,
  OAuthProviderId,
  OAuthProviderInfo,
  SessionUser,
  Viewer,
} from "./types";
export {
  checkUsernameAvailability,
  findUserById,
  findUserByUsername,
  suggestUsername,
  toSessionUser,
  type UsernameAvailability,
} from "./users";
