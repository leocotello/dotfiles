import { LIMITS } from "@/lib/domain/validators";

/**
 * A username suggestion from a display name or an e-mail address, computed in the browser while
 * someone types ("Marina Alves" → `marina_alves`). Same rules as the server's `suggestUsername`;
 * availability is then checked with `checkUsernameAvailabilityAction`. Returns "" when there is
 * nothing to suggest from yet.
 */
export function usernameFromSeed(seed: string): string {
  const trimmed = seed.trim();
  if (!trimmed) return "";
  const source = trimmed.includes("@") ? trimmed.slice(0, trimmed.indexOf("@")) : trimmed;
  const base = source
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, LIMITS.usernameMax)
    .replace(/_+$/g, "");
  if (!base) return "";
  return base.length >= LIMITS.usernameMin ? base : `${base}_user`;
}

/** `base` with a numeric suffix, still within the length limit (`marina` + 2 → `marina2`). */
export function withUsernameSuffix(base: string, suffix: number): string {
  if (suffix <= 1) return base;
  const tail = String(suffix);
  return `${base.slice(0, LIMITS.usernameMax - tail.length)}${tail}`;
}

/** What someone types into the username field, normalised as they type. */
export function normalizeUsernameInput(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, LIMITS.usernameMax);
}
