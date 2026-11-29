/**
 * The app-wide database singleton, opened from `DATABASE_URL`.
 *
 * It is cached on `globalThis` because one process can evaluate this module more than once:
 * Next.js re-evaluates modules on every hot reload in development and bundles server code into
 * several chunks in production. Without the cache each copy would open its own connection pool.
 * Separate processes (the workers of `next build`, scripts) each open their own handle; SQLite's
 * WAL mode and the busy timeout make that safe.
 */

import "server-only";

import { env } from "../config/env";
import { openDatabase, type DatabaseHandle } from "./connection";

const GLOBAL_KEY = Symbol.for("indexator.db");

type GlobalStore = Record<symbol, DatabaseHandle | undefined>;

function getHandle(): DatabaseHandle {
  const store = globalThis as unknown as GlobalStore;
  const existing = store[GLOBAL_KEY];
  if (existing && existing.url === env.DATABASE_URL) return existing;

  // The URL changed under a running process (an edited .env in development): start over.
  existing?.client.close();
  const handle = openDatabase({ url: env.DATABASE_URL, authToken: env.DATABASE_AUTH_TOKEN });
  store[GLOBAL_KEY] = handle;
  return handle;
}

const handle = getHandle();

/** The Drizzle database. Use it for every query; pass `tx` instead inside `db.transaction`. */
export const db = handle.db;

/** The raw libSQL client behind `db`, for statements Drizzle cannot express. */
export const client = handle.client;

/** Resolves when the local database file is ready (WAL on, foreign keys verified). */
export const dbReady = handle.ready;
