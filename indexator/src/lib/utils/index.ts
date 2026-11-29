/**
 * Shared, dependency-light helpers. Everything here is pure and safe to import from both server
 * and client code.
 *
 * - `cn`      — class-name joiner (clsx + tailwind-merge)
 * - `ids`     — `newId()` short URL-safe primary keys, `newToken()` bearer secrets, `isId()`
 * - `slug`    — `slugify`, `checkSlug`, `suggestSlug`, reserved slugs (index URLs `/i/<slug>`)
 * - `dates`   — `ISODate` arithmetic in UTC, business days, look-back dates, period ends
 * - `format`  — Intl-based display formatters (percent, currency, index level, dates, relative time)
 */

export * from "./cn";
export * from "./ids";
export * from "./slug";
export * from "./dates";
export * from "./format";
