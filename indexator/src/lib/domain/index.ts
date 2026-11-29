/**
 * Shared product vocabulary: constants, enums, option lists and zod validators that both client
 * and server code rely on. Nothing in here touches the database, the network or `server-only`.
 *
 * - `categories`       — the 13 index categories (slug, name, description, icon)
 * - `sectors`          — the 11 company sectors
 * - `colors`, `icons`  — index accent colour tokens and cover icon names
 *                        (components: import `getIndexIcon` from `@/lib/domain/icon-registry`)
 * - `methodology`      — weighting methods, rebalance frequencies, return types, periods,
 *                        index type / visibility / status, base value, weight-sum check
 * - `currencies`       — index currencies (USD, EUR, GBP, BRL) and all trading currencies
 * - `countries`        — ISO-2 → country name
 * - `exchanges`        — supported venues, `toSymbol` / `parseSymbol` (`TICKER.MIC`)
 * - `benchmarks`       — benchmark ids, ETF proxies, the mandatory "ETF proxy" note
 * - `sample-accounts`  — seeded sample profiles, the editorial and the demo account
 * - `notifications`    — notification types and their settings labels
 * - `preferences`      — user preferences shape, defaults, `resolvePreferences`
 * - `validators`       — zod schemas and `LIMITS` for every user-entered field
 */

export * from "./benchmarks";
export * from "./categories";
export * from "./colors";
export * from "./countries";
export * from "./currencies";
export * from "./exchanges";
export * from "./exhaustive";
export * from "./icons";
export * from "./methodology";
export * from "./notifications";
export * from "./preferences";
export * from "./sample-accounts";
export * from "./sectors";
export * from "./validators";
