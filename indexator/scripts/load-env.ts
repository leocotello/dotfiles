/**
 * Loads `.env*` files for code that runs outside Next.js (scripts, drizzle-kit), with the same
 * precedence Next.js uses: variables already in the environment win, then `.env.<mode>.local`,
 * `.env.local` (skipped in test mode), `.env.<mode>`, `.env`.
 *
 * Import it for its side effect as the FIRST import of a script, before anything that reads
 * `process.env` (such as `@/lib/config/env`):
 *
 *   import "./load-env";
 *
 * Unlike Next.js this does not expand `$VAR` references inside values.
 */

import { existsSync } from "node:fs";
import path from "node:path";

const mode = process.env.NODE_ENV ?? "development";

const candidates = [
  `.env.${mode}.local`,
  mode === "test" ? null : ".env.local",
  `.env.${mode}`,
  ".env",
];

for (const candidate of candidates) {
  if (!candidate) continue;
  const file = path.resolve(process.cwd(), candidate);
  // `loadEnvFile` never overrides a variable that is already set, so loading the most specific
  // file first gives it the highest priority.
  if (existsSync(file)) process.loadEnvFile(file);
}
