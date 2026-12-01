/**
 * The time zone an index's intraday chart is drawn in. Summing weight per exchange zone keeps the
 * session's date in line with the index's as-of date: a mostly US-listed index reads in New York
 * time even when its single largest holding trades in Taipei.
 */
export function dominantTimeZone(
  holdings: readonly { weight: number; timeZone: string | null }[],
): string {
  const totals = new Map<string, number>();
  for (const { weight, timeZone } of holdings) {
    if (!timeZone || !(weight > 0)) continue;
    totals.set(timeZone, (totals.get(timeZone) ?? 0) + weight);
  }
  let best: string | null = null;
  let bestWeight = 0;
  for (const [zone, weight] of totals) {
    // Ties go to the alphabetically first zone, so the choice does not depend on input order.
    if (weight > bestWeight || (weight === bestWeight && best !== null && zone < best)) {
      best = zone;
      bestWeight = weight;
    }
  }
  return best ?? "UTC";
}
