/**
 * The complete Drizzle schema: every table, its relations and the inferred row types.
 *
 * This barrel has no `server-only` import, so types (and table objects for drizzle-kit) can be
 * loaded anywhere. Application code should normally import from `@/lib/db`.
 */

export * from "./accounts";
export * from "./market";
export * from "./indices";
export * from "./social";
export * from "./relations";
export type * from "./types";
