/**
 * Database helpers for unit tests. Two ways to get a migrated, throwaway database:
 *
 * 1. `createTestDb()` — a brand-new isolated database, for code that takes `db` as an argument:
 *
 *      const t = await createTestDb();
 *      afterAll(() => t.cleanup());
 *      await t.db.insert(users).values({ … });
 *
 * 2. `prepareDefaultTestDb()` — migrates the app-wide `db` singleton, for code that imports
 *    `db` from `@/lib/db` itself. Under vitest that singleton already points at a temporary
 *    file unique to the test file (see `vitest.setup.ts`), never at the development database:
 *
 *      beforeAll(() => prepareDefaultTestDb());
 *
 * Both use real SQLite files (not `:memory:`) so pooling, transactions and constraints behave
 * exactly as they do in the app.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import type { Client } from "@libsql/client";

import { localDatabasePath, openDatabase, type Database } from "./connection";
import { applyMigrations } from "./migrate";

export interface TestDatabase {
  db: Database;
  client: Client;
  url: string;
  /** Closes the connection and deletes the database files. */
  cleanup: () => Promise<void>;
}

/** Creates an isolated temporary database with every migration applied. */
export async function createTestDb(): Promise<TestDatabase> {
  const directory = mkdtempSync(path.join(tmpdir(), "indexator-test-"));
  const url = `file:${path.join(directory, "test.db")}`;
  const handle = openDatabase({ url });
  try {
    await handle.ready;
    await applyMigrations(handle.db);
  } catch (error) {
    handle.client.close();
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
  return {
    db: handle.db,
    client: handle.client,
    url,
    cleanup: async () => {
      handle.client.close();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

/**
 * Applies every migration to the app-wide `db` singleton and returns it. Refuses to run against
 * anything but a temporary database, so a misconfigured test can never touch real data.
 * Idempotent; the files are removed by `vitest.setup.ts` when the test file finishes.
 */
export async function prepareDefaultTestDb(): Promise<Database> {
  const url = process.env.DATABASE_URL ?? "";
  const filePath = localDatabasePath(url);
  if (!filePath || !filePath.startsWith(path.resolve(tmpdir()) + path.sep)) {
    throw new Error(
      `prepareDefaultTestDb() only works on a temporary database, but DATABASE_URL is "${url}".`,
    );
  }
  const { db, dbReady } = await import("./client");
  await dbReady;
  await applyMigrations(db);
  return db;
}
