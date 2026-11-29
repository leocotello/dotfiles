/**
 * Column builders and constraint helpers shared by every table.
 *
 * Schema files use relative imports only and never import `server-only`: drizzle-kit loads them
 * outside of Next.js to generate migrations.
 */

import { sql, type SQL } from "drizzle-orm";
import { check, integer, text, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";

import { newId } from "../../utils/ids";

/** Current time in epoch milliseconds, evaluated by SQLite when a row is written. */
export const nowMs = sql`(cast(unixepoch('subsec') * 1000 as integer))`;

/** Text primary key holding a short nanoid; generated on insert when not supplied. */
export const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => newId());

export const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" }).notNull().default(nowMs);

/** Set on insert by the database and refreshed by Drizzle on every `db.update()`. */
export const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(nowMs)
    .$onUpdateFn(() => new Date());

export const timestamp = (name: string) => integer(name, { mode: "timestamp_ms" });

export const boolean = (name: string) => integer(name, { mode: "boolean" });

/** JSON stored as text. Give it a type with `.$type<…>()`. */
export const json = (name: string) => text(name, { mode: "json" });

/** SQL literal for a JSON column default, e.g. `jsonDefault([])` → `'[]'`. */
export const jsonDefault = (value: unknown): SQL =>
  sql.raw(`'${JSON.stringify(value).replace(/'/g, "''")}'`);

/** CHECK that a text column holds one of the allowed values (the database side of a TS enum). */
export function oneOf(name: string, column: AnySQLiteColumn, values: readonly string[]) {
  const list = values.map((value) => `'${value.replace(/'/g, "''")}'`).join(", ");
  return check(name, sql`${column} in (${sql.raw(list)})`);
}

/** CHECK that a text column is `YYYY-MM-DD` shaped, so string order equals date order. */
export function isoDateShape(name: string, column: AnySQLiteColumn) {
  return check(
    name,
    sql`${column} glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`,
  );
}

/** CHECK that a text column is not blank. */
export function notBlank(name: string, column: AnySQLiteColumn) {
  return check(name, sql`length(trim(${column})) > 0`);
}
