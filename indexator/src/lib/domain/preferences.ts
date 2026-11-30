import { z } from "zod";

import type { ReturnType } from "../engine/types";
import { DEFAULT_INDEX_CURRENCY, INDEX_CURRENCIES, type IndexCurrency } from "./currencies";
import { DEFAULT_RETURN_TYPE, RETURN_TYPE_IDS } from "./methodology";
import { NOTIFICATION_TYPES, type NotificationType } from "./notifications";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

/** Light is the primary experience; `dark` and `system` (follow the device) are opt-in. */
export const DEFAULT_THEME: Theme = "light";

/**
 * Cookie holding this browser's theme preference. Readable by the pre-paint script (so not
 * httpOnly); the server sets it from the saved preference at sign-in, the toggle afterwards.
 */
export const THEME_COOKIE = "theme";

/** One year. */
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Per-user settings stored as JSON in `users.preferences`. */
export interface UserPreferences {
  theme: Theme;
  /** Which series charts and return figures show first. */
  defaultReturnType: ReturnType;
  /** Currency preselected for new indices. */
  displayCurrency: IndexCurrency;
  /** One switch per notification type; `false` = do not create that notification for this user. */
  notifications: Record<NotificationType, boolean>;
}

/**
 * What is actually stored: any subset of the preferences. Missing keys mean "use the default", so
 * adding a preference later needs no data migration. Always read through `resolvePreferences`.
 */
export type StoredUserPreferences = Partial<Omit<UserPreferences, "notifications">> & {
  notifications?: Partial<Record<NotificationType, boolean>>;
};

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  theme: DEFAULT_THEME,
  defaultReturnType: DEFAULT_RETURN_TYPE,
  displayCurrency: DEFAULT_INDEX_CURRENCY,
  notifications: {
    new_follower: true,
    index_followed: true,
    index_liked: true,
    index_commented: true,
    comment_replied: true,
    index_forked: true,
    index_featured: true,
    followed_creator_published: true,
  },
};

/** Validates a partial update coming from a settings form. */
export const userPreferencesPatchSchema = z.strictObject({
  theme: z.enum(THEMES).optional(),
  defaultReturnType: z.enum(RETURN_TYPE_IDS).optional(),
  displayCurrency: z.enum(INDEX_CURRENCIES).optional(),
  notifications: z.partialRecord(z.enum(NOTIFICATION_TYPES), z.boolean()).optional(),
});

export type UserPreferencesPatch = z.infer<typeof userPreferencesPatchSchema>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/**
 * Turns whatever is stored (possibly partial, possibly written by an older version) into complete
 * preferences. Unknown or invalid values fall back to the defaults instead of throwing.
 */
export function resolvePreferences(stored: unknown): UserPreferences {
  const source = isRecord(stored) ? stored : {};
  const storedToggles = isRecord(source.notifications) ? source.notifications : {};
  const notifications = { ...DEFAULT_USER_PREFERENCES.notifications };
  for (const type of NOTIFICATION_TYPES) {
    const value = storedToggles[type];
    if (typeof value === "boolean") notifications[type] = value;
  }
  return {
    theme: pick(source.theme, THEMES, DEFAULT_USER_PREFERENCES.theme),
    defaultReturnType: pick(
      source.defaultReturnType,
      RETURN_TYPE_IDS,
      DEFAULT_USER_PREFERENCES.defaultReturnType,
    ),
    displayCurrency: pick(
      source.displayCurrency,
      INDEX_CURRENCIES,
      DEFAULT_USER_PREFERENCES.displayCurrency,
    ),
    notifications,
  };
}

/** Applies a validated patch on top of stored preferences, producing the new value to store. */
export function mergePreferences(stored: unknown, patch: UserPreferencesPatch): UserPreferences {
  const current = resolvePreferences(stored);
  const notifications = { ...current.notifications };
  for (const type of NOTIFICATION_TYPES) {
    const value = patch.notifications?.[type];
    if (value !== undefined) notifications[type] = value;
  }
  return {
    theme: patch.theme ?? current.theme,
    defaultReturnType: patch.defaultReturnType ?? current.defaultReturnType,
    displayCurrency: patch.displayCurrency ?? current.displayCurrency,
    notifications,
  };
}
