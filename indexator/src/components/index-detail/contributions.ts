/**
 * What moved an index on its latest trading day, from the constituents the detail DTO carries.
 * Pure and client-safe.
 */

export interface ContributionInput {
  id: string;
  /** Drifted weight at the latest close (fraction); `null` before the composition took effect. */
  currentWeight: number | null;
  /** Price change on the latest trading day (fraction). */
  change1d: number | null;
}

export interface DailyContribution {
  id: string;
  /** Share of the index's one-day move, in return points (0.004 = +0.40 pts). */
  value: number;
}

/**
 * Each constituent's contribution to the latest one-day price move.
 *
 * The weights the DTO carries are end-of-day weights; the weight a company had going into the day
 * is that weight with the day's own move taken out again (w / (1 + r), renormalised). Its
 * contribution is then that opening weight times its move, and the contributions add up to the
 * index's price move over the day (exact for a day without a rebalance).
 *
 * Returns `[]` when there is nothing honest to show: no drifted weights yet, or no company with a
 * one-day change.
 */
export function dailyContributions(rows: readonly ContributionInput[]): DailyContribution[] {
  const legs = rows.flatMap((row) =>
    row.currentWeight !== null &&
    row.currentWeight > 0 &&
    row.change1d !== null &&
    Number.isFinite(row.change1d) &&
    row.change1d > -1
      ? [{ id: row.id, opening: row.currentWeight / (1 + row.change1d), change: row.change1d }]
      : [],
  );
  const total = rows.reduce((sum, row) => {
    if (row.currentWeight === null || !(row.currentWeight > 0)) return sum;
    const change = row.change1d !== null && row.change1d > -1 ? row.change1d : 0;
    return sum + row.currentWeight / (1 + change);
  }, 0);
  if (legs.length === 0 || !(total > 0)) return [];
  return legs.map((leg) => ({ id: leg.id, value: (leg.opening / total) * leg.change }));
}

/** The largest positive and the largest negative contributions, `count` of each at most. */
export function topMovers(
  contributions: readonly DailyContribution[],
  count: number,
): { contributors: DailyContribution[]; detractors: DailyContribution[] } {
  const sorted = [...contributions].sort((a, b) => b.value - a.value);
  return {
    contributors: sorted.filter((item) => item.value > 0).slice(0, count),
    detractors: sorted
      .filter((item) => item.value < 0)
      .reverse()
      .slice(0, count),
  };
}
