/**
 * Serialised database writes.
 *
 * The local libSQL driver runs every statement synchronously, including the wait for a lock. A
 * write that starts while an interactive write transaction of the same process is open therefore
 * cannot wait for it: it blocks the whole event loop until the busy timeout expires and then fails
 * with `SQLITE_BUSY`, while the transaction cannot finish because the loop is blocked. So EVERY
 * write of the app — single statements included (a rate-limit hit, a session refresh) — goes
 * through one process-wide queue, in one of three shapes:
 *
 * - `withWriteLock`: one or more statements on `db` that need no atomicity between them.
 * - `writeBatch`: a fixed list of statements executed as one transaction in a single driver call.
 *   Nothing else in the process can run between its `BEGIN` and `COMMIT`.
 * - `writeTransaction`: an interactive transaction, for writes that depend on what they read. Its
 *   callback must only await statements of the transaction itself (and helpers that write through
 *   the `tx` they are given).
 *
 * The lock is re-entrant: a task that already holds it (directly or through a helper it awaits)
 * runs nested `withWriteLock` / `writeTransaction` calls at once instead of queueing behind
 * itself, so helpers can take the lock without knowing whether their caller did.
 */

import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import type { InValue } from "@libsql/client";

import { client, db } from "./client";
import type { Transaction } from "./connection";

const QUEUE_KEY = Symbol.for("indexator.db.writeQueue");
const HOLDER_KEY = Symbol.for("indexator.db.writeLockHolder");

/** Marks the async context of the task that holds the lock; `active` ends with the task. */
interface LockHolder {
  active: boolean;
}

interface LockStore {
  [QUEUE_KEY]?: Promise<unknown>;
  [HOLDER_KEY]?: AsyncLocalStorage<LockHolder>;
}

/** One instance per process, also when this module is evaluated more than once (see `client.ts`). */
function holderContext(): AsyncLocalStorage<LockHolder> {
  const store = globalThis as unknown as LockStore;
  return (store[HOLDER_KEY] ??= new AsyncLocalStorage<LockHolder>());
}

const BUSY_RETRIES = 2;
const BUSY_RETRY_DELAY_MS = 40;

/**
 * Runs `task` after every earlier task of the queue has settled. Called from inside a task that
 * holds the lock, it runs `task` right away (see the file header).
 */
export function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const context = holderContext();
  if (context.getStore()?.active) return task();

  const store = globalThis as unknown as LockStore;
  const previous = store[QUEUE_KEY] ?? Promise.resolve();
  const run = previous.then(() => {
    const holder: LockHolder = { active: true };
    return context.run(holder, async () => {
      try {
        return await task();
      } finally {
        // Work the task started but did not await must queue like everything else afterwards.
        holder.active = false;
      }
    });
  });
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
