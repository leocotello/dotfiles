/**
 * Opens a libSQL database and wraps it in Drizzle. No environment access and no global state:
 * the app-wide singleton lives in `client.ts`, scripts and tests call `openDatabase` directly.
 */

import { mkdirSync } from "node:fs";
import path from "node:path";

import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";

import * as schema from "./schema";

/** The Drizzle database, typed with the full schema (so `db.query.*` knows every relation). */
export type Database = LibSQLDatabase<typeof schema>;

/** The handle passed to a `db.transaction(async (tx) => …)` callback. */
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Accepts either, for helpers that must work both inside and outside a transaction. */
export type DbExecutor = Database | Transaction;

export interface DatabaseHandle {
  url: string;
  /** The underlying libSQL client, for raw statements and for `close()`. */
  client: Client;
  db: Database;
  /**
   * Resolves once a local file has been switched to WAL and foreign-key enforcement has been
   * verified. Queries do not need to wait for it; scripts and tests await it to fail fast.
   */
  ready: Promise<void>;
}

/** How long a statement waits for a lock held by another connection or process before failing. */
const BUSY_TIMEOUT_MS = 5000;

/**
 * The filesystem path behind a `file:` URL (`file:./.data/app.db`, `file:/abs/app.db`,
 * `file:///abs/app.db`), or `null` for in-memory and remote databases.
 */
export function localDatabasePath(url: string): string | null {
  if (!url.startsWith("file:")) return null;
  const withoutScheme = url.slice("file:".length).split("?")[0];
  const filePath = withoutScheme.replace(/^\/\/(localhost)?(?=\/)/, "");
  if (filePath === "" || filePath.startsWith(":memory:")) return null;
  return path.resolve(decodeURIComponent(filePath));
}

async function prepareLocalDatabase(client: Client): Promise<void> {
  // WAL lets readers and one writer work at the same time, which a web server with several
  // workers needs. The mode is stored in the database file, so setting it once is enough.
  await client.execute("PRAGMA journal_mode = WAL");
  // Foreign keys are a per-connection setting and the client pools connections, so they cannot
  // be switched on here for all of them. libSQL enables them by default; make sure that holds.
  const result = await client.execute("PRAGMA foreign_keys");
  if (Number(result.rows[0]?.[0]) !== 1) {
    throw new Error("SQLite foreign key enforcement is off; refusing to use this database.");
  }
}

/**
 * Opens a database. For `file:` URLs the parent directory is created, the busy timeout is set on
 * every pooled connection, WAL is enabled and foreign-key enforcement is verified.
 */
export function openDatabase(options: { url: string; authToken?: string }): DatabaseHandle {
  const { url, authToken } = options;
  const filePath = localDatabasePath(url);
  if (filePath) mkdirSync(path.dirname(filePath), { recursive: true });

  const isLocal = url.startsWith("file:") || url === ":memory:";
  const client = createClient(isLocal ? { url, timeout: BUSY_TIMEOUT_MS } : { url, authToken });
  const db = drizzle(client, { schema });

  const ready = filePath ? prepareLocalDatabase(client) : Promise.resolve();
  // Surface a failed setup in the logs even when nobody awaits `ready`.
  ready.catch((error: unknown) => {
    console.error(`[db] Could not prepare ${url}:`, error);
  });

  return { url, client, db, ready };
}
