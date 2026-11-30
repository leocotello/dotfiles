import "server-only";

import { createHash, randomBytes } from "node:crypto";

/** A 256-bit random bearer secret, base64url encoded (43 characters). */
export function generateSecretToken(): string {
  return randomBytes(32).toString("base64url");
}

/** SHA-256 hex digest. Bearer secrets are only ever stored as this digest. */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,128}$/;

/** Cheap shape check before a client-supplied token is hashed and looked up. */
export function isWellFormedToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}
