/**
 * Return attribution: how much each constituent added to (or took from) the index over a period.
 *
 * Works on the `contributions` data that `computeIndexSeries` returns when asked to
 * (`includeContributions: true`). Everything is on the total-return basis. Because the cumulative
 * contributions are sums of `units × price change`, the rows of any period add up to the index's
 * total return over that period exactly (up to floating-point noise, far below 1e-9).
 */

import { lookbackDate } from "./dates";
import type { ContributionRow, IndexSeriesResult, ISODate, PeriodKey } from "./types";

/** An explicit period. Each bound resolves to the last index date on or before it. */
export interface ContributionRange {
  /** Start of the period; defaults to the first point. A date before the series also means the first point. */
  from?: ISODate;
  /** End of the period; defaults to the last point. */
  to?: ISODate;
}

function lastIndexOnOrBefore(rows: readonly { date: ISODate }[], date: ISODate): number {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (rows[mid].date <= date) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

/**
 * Attribution of the index's total return over a period, one row per constituent that was held at
 * some point in it, largest contribution first (ties in id order).
 *
 * - `period` is a `PeriodKey` ending at the last point (same anchor rule as `periodReturn`) or an
 *   explicit `{ from, to }` range. Default `ALL`.
 * - `contribution`: the constituent's gain in index points divided by the index level at the start
 *   of the period. The rows sum to the index's TR return over the period.
 * - `weight` / `endWeight`: close-of-day weight on the first / last date of the period;
 *   `averageWeight`: the mean start-of-day weight over the days of the period.
 * - `periodReturn`: the constituent's own total return in the index currency, compounded over the
 *   days on which it was held (the whole period for a constituent that was held throughout);
 *   `null` — with a contribution of 0 — when it only joined at the close of the last day.
 *
 * Returns an empty list when the series carries no contribution data, when the history is shorter
 * than the requested period (where `periodReturn` is `null`), or when the period has no days.
 */
export function computeContributions(
  series: Pick<IndexSeriesResult, "points" | "contributions">,
  period: PeriodKey | ContributionRange = "ALL",
): ContributionRow[] {
  const { points, contributions } = series;
  if (!contributions || points.length < 2) return [];

  let start: number;
  let end: number;
  if (typeof period === "string") {
    end = points.length - 1;
    const lookback = lookbackDate(period, points[end].date);
    start = lookback === null ? 0 : lastIndexOnOrBefore(points, lookback);
  } else {
    end = period.to === undefined ? points.length - 1 : lastIndexOnOrBefore(points, period.to);
    start = period.from === undefined ? 0 : Math.max(0, lastIndexOnOrBefore(points, period.from));
  }
  if (start < 0 || end <= start) return [];
  const base = points[start].tr;
  if (!(base > 0)) return [];

  const rows: ContributionRow[] = [];
  for (const id of Object.keys(contributions.cumulative)) {
    const cumulative = contributions.cumulative[id];
    const weights = contributions.weights[id];
    if (!weights || cumulative.length <= end || weights.length <= end) continue;

    let weightSum = 0;
    let growth = 1;
    let heldDays = 0;
    for (let t = start + 1; t <= end; t += 1) {
      const opening = weights[t - 1];
      weightSum += opening;
      if (opening > 0) {
        // Opening position value = weight × level, so this is the constituent's own daily return.
        growth *= 1 + (cumulative[t] - cumulative[t - 1]) / (opening * points[t - 1].tr);
        heldDays += 1;
      }
    }
    if (heldDays === 0 && !(weights[end] > 0)) continue;

    rows.push({
      id,
      weight: weights[start],
      averageWeight: weightSum / (end - start),
      endWeight: weights[end],
      periodReturn: heldDays > 0 ? growth - 1 + 0 : null,
      contribution: (cumulative[end] - cumulative[start]) / base + 0,
    });
  }

  return rows.sort((a, b) => {
    const difference = (b.contribution ?? 0) - (a.contribution ?? 0);
    return difference !== 0 ? difference : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}
