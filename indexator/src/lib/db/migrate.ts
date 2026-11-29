/**
 * Applies the generated SQL migrations in `drizzle/` to a database. Used by
 * `scripts/db-migrate.ts` and by the test helpers; it is not part of the request path.
 */

import path from "node:path";

import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";

import type { Database } from "./connection";

const MIGRATIONS_TABLE = "__drizzle_migrations";

/** `drizzle/` in the app root. Every npm script, vitest and Next.js run from there. */
export function defaultMigrationsFolder(): string {
  return path.resolve(process.cwd(), "drizzle");
}

async function countAppliedMigrations(db: Database): Promise<number> {
  const tables = await db.all<{ name: string }>(
    sql`select name from sqlite_master where type = 'table' and name = ${MIGRATIONS_TABLE}`,
  );
  if (tables.length === 0) return 0;
  const rows = await db.all<{ count: number }>(
    sql`select count(*) as count from ${sql.identifier(MIGRATIONS_TABLE)}`,
  );
  return Number(rows[0]?.count ?? 0);
}

export interface MigrationResult {
  /** Migrations applied by this call (0 when the database was already up to date). */
  applied: number;
  /** Migrations applied in total after this call. */
  total: number;
}

/**
 * Brings a database up to date. Idempotent: already-applied migrations are skipped, and each
 * run happens in one transaction, so a failing migration leaves the database unchanged.
 */
export async function applyMigrations(
  db: Database,
  migrationsFolder: string = defaultMigrationsFolder(),
): Promise<MigrationResult> {
  const before = await countAppliedMigrations(db);
  await migrate(db, { migrationsFolder, migrationsTable: MIGRATIONS_TABLE });
  const total = await countAppliedMigrations(db);
  return { applied: total - before, total };
}
