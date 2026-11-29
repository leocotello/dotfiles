/**
 * Database access (server-only).
 *
 *   import { db, indices, users, type Index } from "@/lib/db";
 *
 * - `db`            — the Drizzle database (libSQL). Supports the SQL builder
 *                     (`db.select().from(indices)`) and relational queries
 *                     (`db.query.indices.findFirst({ with: { owner: true, stats: true } })`).
 * - `client`        — the raw libSQL client; `dbReady` resolves once a local file is set up.
 * - tables          — every table of `./schema`, exported by name (`users`, `indices`, …),
 *                     and the same set as the `schema` namespace.
 * - row types       — `User` / `NewUser`, `Index` / `NewIndex`, … (select / insert shapes).
 * - `Database`, `Transaction`, `DbExecutor` — types for helpers that take a db or a transaction.
 *
 * Conventions: ids are short nanoid strings (generated on insert when omitted), timestamps are
 * `Date` objects stored as epoch milliseconds, market dates are `YYYY-MM-DD` strings, JSON
 * columns are typed and (de)serialised by Drizzle, foreign keys are enforced.
 *
 * Related entry points: `@/lib/db/schema` (tables and types without `server-only`, for type
 * imports in client code), `@/lib/db/migrate` (`applyMigrations`), `@/lib/db/testing`
 * (`createTestDb`, `prepareDefaultTestDb`), `@/lib/db/connection` (`openDatabase` for scripts).
 */

import "server-only";

export { client, db, dbReady } from "./client";
export type { Database, DatabaseHandle, DbExecutor, Transaction } from "./connection";
export * as schema from "./schema";
export * from "./schema";
