/**
 * Slugs are the custom, shareable part of an index URL (`/i/<slug>`): 3–60 characters of
 * `a-z`, `0-9` and single hyphens, never starting or ending with a hyphen.
 */

export const SLUG_MIN_LENGTH = 3;
export const SLUG_MAX_LENGTH = 60;

/** Format only; length is checked separately so error messages can be specific. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Slugs nobody may claim: route names that could be confused with app pages, file conventions
 * under `/i/<slug>/…`, and names that would impersonate the platform.
 */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "about",
  "account",
  "admin",
  "all",
  "api",
  "app",
  "assets",
  "auth",
  "collections",
  "compare",
  "create",
  "delete",
  "draft",
  "drafts",
  "edit",
  "explore",
  "favicon",
  "forgot-password",
  "help",
  "home",
  "index",
  "indexator",
  "indices",
  "legal",
  "library",
  "login",
  "logout",
  "new",
  "notifications",
  "null",
  "official",
  "onboarding",
  "opengraph-image",
  "plans",
  "privacy",
  "profile",
  "public",
  "reset-password",
  "robots",
  "search",
  "settings",
  "sign-in",
  "sign-out",
  "sign-up",
  "signin",
  "signout",
  "signup",
  "sitemap",
  "static",
  "stocks",
  "support",
  "terms",
  "twitter-image",
  "undefined",
]);

/**
 * Turns free text into slug form: accents are folded to ASCII, `&` becomes "and", apostrophes are
 * dropped and every other run of non-alphanumerics becomes one hyphen.
 *
 * The result can be shorter than `SLUG_MIN_LENGTH` or empty (e.g. for non-Latin input); use
 * `suggestSlug` when a valid slug is required.
 */
export function slugify(input: string, maxLength: number = SLUG_MAX_LENGTH): string {
  const ascii = input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’‘`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return ascii.slice(0, maxLength).replace(/-+$/g, "");
}

/** `true` when the value has valid slug format and length (reserved words are not considered). */
export function isValidSlug(value: string): boolean {
  return (
    value.length >= SLUG_MIN_LENGTH && value.length <= SLUG_MAX_LENGTH && SLUG_PATTERN.test(value)
  );
}

export function isReservedSlug(value: string): boolean {
  return RESERVED_SLUGS.has(value);
}

export type SlugCheck = { ok: true; slug: string } | { ok: false; error: string };

/** Full validation of a user-chosen slug, with a message suitable for a form field. */
export function checkSlug(value: string): SlugCheck {
  if (value.length < SLUG_MIN_LENGTH) {
    return { ok: false, error: `Use at least ${SLUG_MIN_LENGTH} characters.` };
  }
  if (value.length > SLUG_MAX_LENGTH) {
    return { ok: false, error: `Use at most ${SLUG_MAX_LENGTH} characters.` };
  }
  if (!SLUG_PATTERN.test(value)) {
    return {
      ok: false,
      error: "Use lowercase letters, numbers and single hyphens, e.g. my-ai-thesis.",
    };
  }
  if (isReservedSlug(value)) {
    return { ok: false, error: "This address is reserved. Please choose another one." };
  }
  return { ok: true, slug: value };
}

const MAX_SUFFIX_LENGTH = 20;

/**
 * Appends `-<suffix>` to a slug, trimming the base so the result still fits `SLUG_MAX_LENGTH`.
 * Used to resolve collisions (`my-index` → `my-index-2`).
 */
export function withSlugSuffix(slug: string, suffix: string | number): string {
  const tail = `-${slugify(String(suffix), MAX_SUFFIX_LENGTH)}`;
  const base = slug.slice(0, SLUG_MAX_LENGTH - tail.length).replace(/-+$/g, "");
  return `${base}${tail}`;
}

/**
 * Always returns a valid, non-reserved slug for a name. When the name alone cannot produce one
 * (too short, non-Latin, reserved) the `fallbackSuffix` (e.g. a few random characters) is appended.
 */
export function suggestSlug(name: string, fallbackSuffix: string): string {
  const base = slugify(name);
  if (checkSlug(base).ok) return base;
  const suffix = slugify(fallbackSuffix, MAX_SUFFIX_LENGTH - 4) || "x";
  const candidate = withSlugSuffix(base || "index", suffix);
  return checkSlug(candidate).ok ? candidate : withSlugSuffix("index", `${suffix}-idx`);
}
