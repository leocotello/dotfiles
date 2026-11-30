/**
 * Tiny, locale-independent text helpers for the messages the engine generates (warnings, event
 * notes, the methodology description). Deterministic on every runtime: no `Intl`.
 */

/** `1000` → `1,000`; `1234.5` → `1,234.5`. Rounds to at most `maxDecimals` and drops trailing zeros. */
export function formatNumber(value: number, maxDecimals = 2): string {
  if (!Number.isFinite(value)) return "—";
  const [whole, decimals = ""] = Math.abs(value).toFixed(maxDecimals).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const trimmed = decimals.replace(/0+$/, "");
  const sign = value < 0 && Number(whole + decimals) !== 0 ? "-" : "";
  return `${sign}${grouped}${trimmed ? `.${trimmed}` : ""}`;
}

/** `0.0833` → `8.33%`; `0.25` → `25%`. Drops trailing zeros. */
export function formatPercent(fraction: number, maxDecimals = 2): string {
  return `${formatNumber(fraction * 100, maxDecimals)}%`;
}

/** `["A"]` → `A`; `["A", "B"]` → `A and B`; `["A", "B", "C"]` → `A, B and C`. */
export function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** `plural(1, "company", "companies")` → `1 company`; `plural(3, "constituent")` → `3 constituents`. */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
