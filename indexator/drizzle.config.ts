import "./scripts/load-env";

import { defineConfig } from "drizzle-kit";

/**
 * drizzle-kit configuration. `npm run db:generate` diffs the schema against `drizzle/` and writes
 * a new SQL migration; `npm run db:migrate` applies migrations (through scripts/db-migrate.ts,
 * not drizzle-kit). The credentials below are only used by ad-hoc commands such as
 * `drizzle-kit studio`.
 *
 * This file reads `process.env` directly instead of `src/lib/config/env.ts`, which is
 * `server-only` and cannot be loaded by drizzle-kit.
 */
export default defineConfig({
  dialect: "turso",
  schema: "./src/lib/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL || "file:./.data/indexator.db",
    authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
  },
});
