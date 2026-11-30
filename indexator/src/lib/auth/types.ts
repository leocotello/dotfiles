/**
 * Auth types that client components may import (`import type { SessionUser } from "@/lib/auth/types"`).
 */

import type { PlanId } from "../billing/plans";
import type { CategorySlug } from "../domain/categories";
import type { IndexColor } from "../domain/colors";
import type { UserPreferences } from "../domain/preferences";

/** The signed-in user as the app sees it. Never contains the password hash or e-mail tokens. */
export interface SessionUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  bio: string | null;
  avatarColor: IndexColor;
  avatarUrl: string | null;
  plan: PlanId;
  isEditorial: boolean;
  /**
   * A seeded sample account (the shared demo account among them): its password and username
   * cannot be changed and it cannot be deleted, so do not offer those controls.
   */
  isSample: boolean;
  isPrivate: boolean;
  interests: CategorySlug[];
  preferences: UserPreferences;
  onboardedAt: Date | null;
  /** False for accounts that only sign in through Google / GitHub. */
  hasPassword: boolean;
}

/** The minimal identity services take for access control. */
export type Viewer = { id: string } | null;

export type FieldErrors = Record<string, string[]>;

/** What every auth server action returns. */
export type ActionResult<T extends object = object> =
  ({ ok: true } & T) | { ok: false; error: string; fieldErrors?: FieldErrors };

export type OAuthProviderId = "google" | "github";

export interface OAuthProviderInfo {
  id: OAuthProviderId;
  /** Button label, e.g. "Google". */
  name: string;
  /** Where the sign-in button points (a GET route handler). */
  href: string;
}
