import { customAlphabet } from "nanoid";

const ALPHANUMERIC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Default length of entity ids: 62^12 ≈ 3.2e21 combinations. */
export const ID_LENGTH = 12;

const generateId = customAlphabet(ALPHANUMERIC, ID_LENGTH);
const generateToken = customAlphabet(ALPHANUMERIC, 40);

/**
 * A short, URL-safe primary key (letters and digits only, so it never needs escaping and never
 * starts with a dash). Backed by the platform CSPRNG.
 */
export function newId(size: number = ID_LENGTH): string {
  return generateId(size);
}

/**
 * A high-entropy secret for session cookies, password-reset links and similar bearer tokens
 * (40 alphanumeric characters ≈ 238 bits by default). Store only a hash of it.
 */
export function newToken(size: number = 40): string {
  return generateToken(size);
}

const ID_PATTERN = /^[0-9A-Za-z_-]{1,64}$/;

/**
 * Cheap shape check for ids arriving from the client, before they are used in a query. Accepts any
 * URL-safe id (seeded reference rows may use readable ids), not only `newId()` output.
 */
export function isId(value: unknown): value is string {
  return typeof value === "string" && ID_PATTERN.test(value);
}
