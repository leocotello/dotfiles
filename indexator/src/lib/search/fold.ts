/**
 * Accent- and case-folding for search, so "itau" finds "Itaú" and "SOCIETE" finds "Société
 * Générale".
 *
 * SQLite's `lower()` only folds ASCII and the database has no `unaccent` (and nesting enough
 * `replace()` calls overflows its parser), so search folds in JavaScript: SQL narrows the rows
 * (`lower()` matching for pure-ASCII text, every row with non-ASCII text kept) and `foldText`
 * decides on the rest.
 */

import { sql, type SQL } from "drizzle-orm";

const SPECIAL: Record<string, string> = {
  ß: "ss",
  ẞ: "ss",
  æ: "ae",
  Æ: "ae",
  œ: "oe",
  Œ: "oe",
  ø: "o",
  Ø: "o",
  ł: "l",
  Ł: "l",
  đ: "d",
  Đ: "d",
  ð: "d",
  Ð: "d",
  þ: "th",
  Þ: "th",
  ı: "i",
  ħ: "h",
  Ħ: "h",
};

/** Lower-case, accents removed (é → e, ß → ss, ø → o). */
export function foldText(value: string): string {
  let out = "";
  for (const char of value.normalize("NFC")) out += SPECIAL[char] ?? char;
  return out
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase();
}

/** Escapes `%`, `_` and `\` for `LIKE … ESCAPE '\'`. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** `lower(expression) LIKE '%term%'` with the term taken literally. */
export function containsSql(expression: SQL | unknown, folded: string): SQL {
  return sql`lower(${expression}) like ${`%${escapeLike(folded)}%`} escape '\\'`;
}

/** `lower(expression) LIKE 'term%'` with the term taken literally. */
export function startsWithSql(expression: SQL | unknown, folded: string): SQL {
  return sql`lower(${expression}) like ${`${escapeLike(folded)}%`} escape '\\'`;
}

/** True when the text holds anything outside printable ASCII (then only `foldText` can match it). */
export function nonAsciiSql(expression: SQL | unknown): SQL {
  return sql`(${expression} glob '*[^ -~]*')`;
}

/**
 * Match tier of `text` for `query` (both folded): 0 exact, 1 prefix, 2 word prefix, 3 substring,
 * `null` no match.
 */
export function matchTier(text: string, query: string): 0 | 1 | 2 | 3 | null {
  if (text === query) return 0;
  if (text.startsWith(query)) return 1;
  if (text.includes(` ${query}`) || text.includes(`-${query}`) || text.includes(`(${query}`)) {
    return 2;
  }
  if (text.includes(query)) return 3;
  return null;
}
