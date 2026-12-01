/**
 * The context lines of a list of index figures: which period, which date and which currency they
 * are in. Pure and client-safe; shared by Explore, search, profile and home lists.
 */
import type { PeriodKey } from "@/lib/engine";
import type { IndexCardData } from "@/lib/indices/types";
import { formatDate } from "@/lib/utils/format";

type WithStats = Pick<IndexCardData, "stats">;

/** The base currency of the app; other currencies are named next to their figures. */
export const HOME_CURRENCY = "USD";

/** The latest `stats.asOf` among `items`; `null` when none has a track record. */
export function latestAsOf(items: readonly WithStats[]): string | null {
  let latest: string | null = null;
  for (const item of items) {
    const asOf = item.stats?.asOf;
    if (asOf && (latest === null || asOf > latest)) latest = asOf;
  }
  return latest;
}

/** "Figures as of Nov 27, 2026", or `null` when no item has a track record. */
export function asOfLine(items: readonly WithStats[]): string | null {
  const asOf = latestAsOf(items);
  return asOf ? `Figures as of ${formatDate(asOf)}` : null;
}

/** "1Y total return", or "Total return since each index's start" for `ALL`. */
export function periodReturnLabel(period: PeriodKey): string {
  return period === "ALL" ? "Total return since each index’s start" : `${period} total return`;
}

/**
 * The caption of a ranked list: "1Y total return · as of Nov 27, 2026 · each index in its own
 * currency". The as-of part is left out when no item has a track record.
 */
export function rankingCaption(period: PeriodKey, items: readonly WithStats[]): string {
  const asOf = latestAsOf(items);
  return [
    periodReturnLabel(period),
    asOf ? `as of ${formatDate(asOf)}` : null,
    "each index in its own currency",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "since Jan 2020" for a since-start figure; `null` without a start date. */
export function sinceLabel(effectiveStart: string | null): string | null {
  return effectiveStart ? `since ${formatDate(effectiveStart, "monthYear")}` : null;
}

/** The currency code to show next to a figure: only when it is not the app's base currency. */
export function foreignCurrency(currency: string): string | null {
  return currency === HOME_CURRENCY ? null : currency;
}
