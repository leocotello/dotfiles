/**
 * Serialised database writes.
 *
 * The local libSQL driver runs every statement synchronously, including the wait for a lock. Two
 * write transactions that overlap inside one process therefore cannot wait for each other: the
 * second blocks the whole event loop until the busy timeout expires and then fails with
 * `SQLITE_BUSY`, while the first cannot finish because the loop is blocked. All multi-statement
 * writes of this module go through one process-wide queue so that never happens, and through one
 * of two shapes:
 *
 * - `writeBatch`: a fixed list of statements executed as one transaction in a single driver call.
 *   Nothing else in the process can run between its `BEGIN` and `COMMIT`.
 * - `writeTransaction`: an interactive transaction, for writes that depend on what they read. Its
 *   callback must only await statements of the transaction itself.
 */

import "server-only";

import type { InValue } from "@libsql/client";

import { client, db, type Transaction } from "@/lib/db";

const QUEUE_KEY = Symbol.for("indexator.db.writeQueue");
type QueueStore = Record<symbol, Promise<unknown> | undefined>;

const BUSY_RETRIES = 2;
const BUSY_RETRY_DELAY_MS = 40;

/** Runs `task` after every earlier task of the queue has settled. */
export function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const store = globalThis as unknown as QueueStore;
  const previous = store[QUEUE_KEY] ?? Promise.resolve();
  const run = previous.then(task);
  // The queue itself never rejects, so one failed task does not fail the ones behind it.
  store[QUEUE_KEY] = run.catch(() => undefined);
  return run;
}

function isBusy(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as { code?: unknown }).code;
  return (
    (typeof code === "string" && code.startsWith("SQLITE_BUSY")) ||
    /SQLITE_BUSY|database is locked/i.test(error.message)
  );
}

/** Another process may hold the write lock for longer than the busy timeout; try again briefly. */
async function retryWhenBusy<T>(task: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      if (attempt >= BUSY_RETRIES || !isBusy(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, BUSY_RETRY_DELAY_MS * (attempt + 1)));
    }
  }
}

/** `true` when a database error is a UNIQUE / PRIMARY KEY violation. */
export function isUniqueViolation(error: unknown): boolean {
  for (let current: unknown = error; current instanceof Error; current = current.cause) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && /CONSTRAINT_(UNIQUE|PRIMARYKEY)/.test(code)) return true;
    if (/UNIQUE constraint failed/i.test(current.message)) return true;
  }
  return false;
}

/** `true` when a database error is a FOREIGN KEY violation (a referenced row is gone). */
export function isForeignKeyViolation(error: unknown): boolean {
  for (let current: unknown = error; current instanceof Error; current = current.cause) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && code.includes("CONSTRAINT_FOREIGNKEY")) return true;
    if (/FOREIGN KEY constraint failed/i.test(current.message)) return true;
  }
  return false;
}

/** Any Drizzle query builder that can be turned into SQL. */
export interface BatchStatement {
  toSQL(): { sql: string; params: unknown[] };
}

/** Executes the statements as one atomic write transaction. All or nothing. */
export async function writeBatch(statements: readonly BatchStatement[]): Promise<void> {
  if (statements.length === 0) return;
  const built = statements.map((statement) => {
    const { sql, params } = statement.toSQL();
    return { sql, args: params as InValue[] };
  });
  await withWriteLock(() => retryWhenBusy(() => client.batch(built, "write")));
}

/**
 * Runs an interactive write transaction. `work` must only await statements issued on `tx`:
 * awaiting anything else (market data, another query on `db`) while the transaction is open
 * lets other writers of this process run into its lock.
 */
export function writeTransaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
  return withWriteLock(() => retryWhenBusy(() => db.transaction(work)));
}
