/**
 * Chart colour assignment. Series and slices get one of the eight validated palette steps
 * (`--chart-1` … `--chart-8`, colour-blind separated in both themes) or the neutral `muted` step,
 * which is reserved for "Other" and for de-emphasised series such as a benchmark.
 *
 * Colour follows the entity, never its rank: assign once from a stable key order and keep the
 * mapping when series are toggled or filtered.
 */

export const CHART_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

/** A palette step (1–8) or the neutral step. */
export type ChartColor = (typeof CHART_SLOTS)[number] | "muted";

/** The CSS colour of a palette step, for `fill` / `stroke` / `background`. */
export function chartColorVar(color: ChartColor): string {
  return color === "muted" ? "var(--chart-muted)" : `var(--chart-${color})`;
}

/** The stroke colour of a line series: like `chartColorVar`, but `muted` uses the brighter benchmark grey. */
export function chartLineColorVar(color: ChartColor): string {
  return color === "muted" ? "var(--chart-benchmark)" : `var(--chart-${color})`;
}

/** The text colour that reads on a fill of that step (white or near-black, per theme). */
export function chartOnColorVar(color: ChartColor): string {
  return color === "muted" ? "var(--chart-muted-on)" : `var(--chart-${color}-on)`;
}

/**
 * Stroke patterns that tell series apart without colour. Applied from the third visible series on;
 * index 0 (the primary series) is always solid.
 */
export const SERIES_DASHES = ["", "6 3", "1.5 3", "9 3 1.5 3", "3 2"] as const;

/**
 * Maps keys to palette steps in the order given, skipping steps already taken by `fixed`.
 * Keys past the eighth step get `muted` (fold them into "Other" before drawing).
 *
 * @example assignChartColors(["ai-revolution", "sp500"], { sp500: "muted" })
 *          // Map { "ai-revolution" → 1, "sp500" → "muted" }
 */
export function assignChartColors(
  keys: readonly string[],
  fixed: Readonly<Record<string, ChartColor>> = {},
): Map<string, ChartColor> {
  const result = new Map<string, ChartColor>();
  const taken = new Set<ChartColor>(Object.values(fixed));
  const free = CHART_SLOTS.filter((slot) => !taken.has(slot));
  let next = 0;
  for (const key of keys) {
    if (result.has(key)) continue;
    const preset = fixed[key];
    if (preset !== undefined) {
      result.set(key, preset);
    } else {
      result.set(key, next < free.length ? free[next] : "muted");
      next += 1;
    }
  }
  return result;
}

/** One slice of a part-to-whole chart (donut, allocation bar). */
export interface ShareDatum {
  key: string;
  label: string;
  /** Fraction of the whole (0.25 = 25%). */
  value: number;
  /** Optional fixed colour; otherwise assigned by position. */
  color?: ChartColor;
}

export interface ResolvedShare extends ShareDatum {
  color: ChartColor;
  /** Members merged into this slice (only on the "Other" slice). */
  members?: readonly ShareDatum[];
}

export const OTHER_KEY = "other";

/**
 * Keeps at most `max` slices (largest first unless `keepOrder`), folds the rest into one "Other"
 * slice in the neutral colour, and assigns colours. A slice whose key is already `other` is merged
 * into the folded one.
 */
export function foldShares(
  data: readonly ShareDatum[],
  { max = 8, keepOrder = false, otherLabel = "Other" } = {},
): ResolvedShare[] {
  const positive = data.filter((datum) => Number.isFinite(datum.value) && datum.value > 0);
  const ordered = keepOrder ? positive : [...positive].sort((a, b) => b.value - a.value);
  const named = ordered.filter((datum) => datum.key !== OTHER_KEY);
  const presetOther = ordered.filter((datum) => datum.key === OTHER_KEY);
  const overflow = named.length + (presetOther.length > 0 ? 1 : 0) > max;
  const kept = overflow ? named.slice(0, max - 1) : named;
  const folded = [...(overflow ? named.slice(max - 1) : []), ...presetOther];

  const fixed: Record<string, ChartColor> = {};
  for (const datum of kept) if (datum.color !== undefined) fixed[datum.key] = datum.color;
  const colors = assignChartColors(
    kept.map((datum) => datum.key),
    fixed,
  );
  const result: ResolvedShare[] = kept.map((datum) => ({
    ...datum,
    color: colors.get(datum.key) ?? "muted",
  }));
  if (folded.length > 0) {
    result.push({
      key: OTHER_KEY,
      label: folded.length === 1 && presetOther.length === 1 ? presetOther[0].label : otherLabel,
      value: folded.reduce((sum, datum) => sum + datum.value, 0),
      color: "muted",
      members: folded,
    });
  }
  return result;
}
