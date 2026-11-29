/**
 * Applies pending migrations to the database in `DATABASE_URL`.
 *
 *   npm run db:migrate              bring the database up to date (idempotent)
 *   npm run db:migrate -- --fresh   delete the local database file first, then migrate
 *
 * `--fresh` only works for `file:` URLs; it refuses to touch a remote database.
 */

import "./load-env";

import { rmSync } from "node:fs";

import { env } from "@/lib/config/env";
import { localDatabasePath, openDatabase } from "@/lib/db/connection";
import { applyMigrations } from "@/lib/db/migrate";

const SQLITE_SIDE_FILES = ["", "-wal", "-shm", "-journal"];

async function main(): Promise<void> {
  const fresh = process.argv.includes("--fresh");
  const url = env.DATABASE_URL;

  if (fresh) {
    const filePath = localDatabasePath(url);
    if (!filePath) {
      throw new Error(`--fresh needs a local file: database, but DATABASE_URL is "${url}".`);
    }
    for (const suffix of SQLITE_SIDE_FILES) rmSync(`${filePath}${suffix}`, { force: true });
    console.log(`[db] Removed ${filePath}`);
  }

  const handle = openDatabase({ url, authToken: env.DATABASE_AUTH_TOKEN });
  try {
    await handle.ready;
    const { applied, total } = await applyMigrations(handle.db);
    console.log(
      applied === 0
        ? `[db] ${url} is up to date (${total} migration${total === 1 ? "" : "s"}).`
        : `[db] Applied ${applied} migration${applied === 1 ? "" : "s"} to ${url} (${total} in total).`,
    );
  } finally {
    handle.client.close();
  }
}

main().catch((error: unknown) => {
  console.error("[db] Migration failed:", error);
  process.exit(1);
});
