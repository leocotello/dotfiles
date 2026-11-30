/**
 * Weight helpers shared by the calculation (`series.ts`) and the index builder UI.
 *
 * Weights are fractions (0.25 = 25%) keyed by constituent id. Anything that has to add up
 * *exactly* — displayed percentages, slider positions — is worked out in integer basis points
 * (1 bp = 0.01% = 0.0001), because sums of binary floating-point fractions drift.
 */

/** Weights as fractions, keyed by constituent id. Key order is preserved by every helper. */
export type WeightMap = Record<string, number>;

/** Basis points in a whole (100% = 10,000 bp). */
export const BPS_PER_UNIT = 10_000;

/** Target weights are accepted when their sum differs from 1 by at most this much. */
export const WEIGHT_SUM_TOLERANCE = 1e-6;

export const DEFAULT_MIN_CONSTITUENTS = 2;
export const DEFAULT_MAX_CONSTITUENTS = 50;

/* ------------------------------ percent / fraction / bp ------------------------------ */

/** `0.3333` → `3333`. Rounds to the nearest whole basis point. */
export function fractionToBps(fraction: number): number {
  return Number.isFinite(fraction) ? Math.round(fraction * BPS_PER_UNIT) : 0;
}

/** `3333` → `0.3333` (the closest double to the decimal, with no accumulated error). */
export function bpsToFraction(bps: number): number {
  return bps / BPS_PER_UNIT;
}

/** `33.33` → `3333`. Rounds to the nearest whole basis point. */
export function percentToBps(percent: number): number {
  return Number.isFinite(percent) ? Math.round(percent * 100) : 0;
}

/** `3333` → `33.33`. */
export function bpsToPercent(bps: number): number {
  return bps / 100;
}

/** `33.33` → `0.3333`, via basis points so `7` becomes exactly `0.07` (not `0.07000000000000001`). */
export function percentToFraction(percent: number): number {
  return bpsToFraction(percentToBps(percent));
}

/** `0.3333` → `33.33`, rounded to two decimals via basis points (`0.07` → `7`, not `7.000000000000001`). */
export function fractionToPercent(fraction: number): number {
  return bpsToPercent(fractionToBps(fraction));
}

/* ------------------------------------ apportionment ----------------------------------- */

function sanitize(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * Largest-remainder (Hamilton) apportionment: splits `total` whole units over `values` in
 * proportion to them. Every share is the exact share rounded down or up, and the shares add up to
 * exactly `total`. Leftover units go to the largest fractional remainders; ties go to the larger
 * value, then to the earlier position, so the result is deterministic. All zeros when the values
 * sum to nothing.
 */
export function apportion(values: readonly number[], total: number): number[] {
  const clean = values.map(sanitize);
  const sum = clean.reduce((acc, value) => acc + value, 0);
  const units = Math.max(0, Math.round(total));
  if (sum <= 0 || units === 0) return clean.map(() => 0);

  const exact = clean.map((value) => (value / sum) * units);
  const shares = exact.map((value) => Math.min(units, Math.floor(value)));
  const order = clean
    .map((_, index) => index)
    .sort((a, b) => {
      const byRemainder = exact[b] - shares[b] - (exact[a] - shares[a]);
      if (byRemainder !== 0) return byRemainder;
      const byValue = clean[b] - clean[a];
      return byValue !== 0 ? byValue : a - b;
    });

  let left = units - shares.reduce((acc, value) => acc + value, 0);
  for (let i = 0; left > 0; i = (i + 1) % order.length, left -= 1) shares[order[i]] += 1;
  // Unreachable with exact arithmetic; guards against a rounding error in `exact`.
  for (let i = order.length - 1; left < 0; i = (i - 1 + order.length) % order.length) {
    if (shares[order[i]] > 0) {
      shares[order[i]] -= 1;
      left += 1;
    }
  }
  return shares;
}

/* --------------------------------- target weights ------------------------------------ */

/** Equal weighting: `1 / n` for every id (duplicates are counted once). */
export function equalWeights(ids: readonly string[]): WeightMap {
  const unique = [...new Set(ids)];
  const weights: WeightMap = {};
  for (const id of unique) weights[id] = 1 / unique.length;
  return weights;
}

/**
 * Market-cap weights for caps given in input order (the array form used by the calculation).
 * See `marketCapWeights` for the rule applied to unknown caps.
 */
export function marketCapWeightList(caps: readonly (number | null | undefined)[]): number[] {
  const count = caps.length;
  const clean = caps.map(sanitize);
  const known = clean.filter((cap) => cap > 0).length;
  const total = clean.reduce((acc, cap) => acc + cap, 0);
  if (known === 0) return clean.map(() => 1 / count);
  const knownShare = known / count;
  return clean.map((cap) => (cap > 0 ? (cap / total) * knownShare : 1 / count));
}

/**
 * Market-cap weighting: each weight is proportional to its market capitalisation (all caps in the
 * same currency). A constituent whose cap is unknown (`null`, missing, zero or not finite) gets an
 * equal-weight share `1 / n`, and the rest is split by market cap among the others; when no cap is
 * known the result is plain equal weighting. The weights always sum to 1.
 */
export function marketCapWeights(caps: Record<string, number | null | undefined>): WeightMap {
  const ids = Object.keys(caps);
  const list = marketCapWeightList(ids.map((id) => caps[id]));
  const weights: WeightMap = {};
  ids.forEach((id, index) => {
    weights[id] = list[index];
  });
  return weights;
}

/**
 * Rescales weights so they sum to 1. Negative and non-finite entries count as 0. When nothing is
 * positive there is no proportion to keep, so every id gets an equal weight.
 */
export function normalizeWeights(weights: WeightMap): WeightMap {
  const ids = Object.keys(weights);
  const total = ids.reduce((acc, id) => acc + sanitize(weights[id]), 0);
  if (total <= 0) return equalWeights(ids);
  const normalized: WeightMap = {};
  for (const id of ids) normalized[id] = sanitize(weights[id]) / total;
  return normalized;
}

/* ------------------------------------ validation ------------------------------------- */

export type WeightIssueCode =
  "TOO_FEW" | "TOO_MANY" | "DUPLICATE" | "NOT_A_NUMBER" | "NOT_POSITIVE" | "SUM_NOT_ONE";

/** One reason a set of target weights is not acceptable. */
export interface WeightIssue {
  code: WeightIssueCode;
  /** Plain English, safe to show next to the weight controls. */
  message: string;
  /** The constituent the issue is about; absent for issues about the set as a whole. */
  id?: string;
}

export interface WeightValidationOptions {
  /** Default 2. */
  minConstituents?: number;
  /** Default 50. */
  maxConstituents?: number;
  /** Largest accepted distance of the sum from 1. Default `WEIGHT_SUM_TOLERANCE` (1e-6). */
  tolerance?: number;
}

/** Target weights as a map, or as a list (which lets duplicates be detected). */
export type TargetWeightInput =
  WeightMap | ReadonlyArray<{ id: string; targetWeight?: number | null }>;

function describeTotal(total: number): string {
  for (const decimals of [2, 4, 6]) {
    const text = (total * 100).toFixed(decimals);
    if (Number(text) !== 100) return text;
  }
  return (total * 100).toFixed(8);
}

/**
 * Checks target weights before they are saved: 2–50 constituents (configurable), no duplicate,
 * every weight a number above 0, and the sum equal to 1 within 1e-6. Returns every problem found;
 * an empty list means the weights are valid. Run it on the client and again on the server.
 */
export function validateTargetWeights(
  input: TargetWeightInput,
  options: WeightValidationOptions = {},
): WeightIssue[] {
  const min = options.minConstituents ?? DEFAULT_MIN_CONSTITUENTS;
  const max = options.maxConstituents ?? DEFAULT_MAX_CONSTITUENTS;
  const tolerance = options.tolerance ?? WEIGHT_SUM_TOLERANCE;
  const entries: { id: string; weight: unknown }[] = Array.isArray(input)
    ? (input as ReadonlyArray<{ id: string; targetWeight?: number | null }>).map((entry) => ({
        id: entry.id,
        weight: entry.targetWeight,
      }))
    : Object.entries(input as WeightMap).map(([id, weight]) => ({ id, weight }));

  const issues: WeightIssue[] = [];
  if (entries.length < min) {
    issues.push({
      code: "TOO_FEW",
      message: `Add at least ${min} companies (there ${entries.length === 1 ? "is" : "are"} ${entries.length}).`,
    });
  }
  if (entries.length > max) {
    issues.push({
      code: "TOO_MANY",
      message: `An index can hold at most ${max} companies (there are ${entries.length}).`,
    });
  }

  const seen = new Set<string>();
  let total = 0;
  let summable = true;
  for (const { id, weight } of entries) {
    if (seen.has(id)) {
      issues.push({ code: "DUPLICATE", message: "This company is listed more than once.", id });
    }
    seen.add(id);
    if (typeof weight !== "number" || !Number.isFinite(weight)) {
      issues.push({ code: "NOT_A_NUMBER", message: "Enter a weight for this company.", id });
      summable = false;
    } else {
      if (weight <= 0) {
        issues.push({ code: "NOT_POSITIVE", message: "The weight must be above 0%.", id });
      }
      total += weight;
    }
  }

  if (summable && entries.length > 0 && Math.abs(total - 1) > tolerance) {
    issues.push({
      code: "SUM_NOT_ONE",
      message: `Weights add up to ${describeTotal(total)}% but must total 100%.`,
    });
  }
  return issues;
}

/* --------------------------------- display rounding ---------------------------------- */

/**
 * Rounds weights to whole basis points with the largest-remainder method. The result is integers
 * that add up to exactly 10,000 (or to nothing when every weight is 0). Weights that do not sum to
 * 1 are rescaled first.
 */
export function roundWeightsToBps(weights: WeightMap): Record<string, number> {
  const ids = Object.keys(weights);
  const shares = apportion(
    ids.map((id) => weights[id]),
    BPS_PER_UNIT,
  );
  const rounded: Record<string, number> = {};
  ids.forEach((id, index) => {
    rounded[id] = shares[index];
  });
  return rounded;
}

/**
 * Rounds weights for display with the largest-remainder method and returns **percentages**
 * (`33.34`, not `0.3334`) that add up to exactly 100 at the given number of decimals (default 2,
 * i.e. the displayed figures sum to 100.00). To sum them without floating-point noise, add the
 * integers from `roundWeightsToBps` (or `percentToBps` of each value) instead.
 */
export function roundWeightsForDisplay(weights: WeightMap, decimals = 2): WeightMap {
  const places = Math.min(6, Math.max(0, Math.trunc(decimals)));
  const scale = 10 ** places;
  const ids = Object.keys(weights);
  const shares = apportion(
    ids.map((id) => weights[id]),
    100 * scale,
  );
  const rounded: WeightMap = {};
  ids.forEach((id, index) => {
    rounded[id] = shares[index] / scale;
  });
  return rounded;
}

/* ------------------------------------- sliders ---------------------------------------- */

/**
 * `adjustWeight` on integer basis points. `bps` must hold non-negative integers; the result holds
 * integers with the same keys that add up to exactly 10,000 (see `adjustWeight` for the rules).
 */
export function adjustWeightBps(
  bps: Record<string, number>,
  id: string,
  newBps: number,
  lockedIds: Iterable<string> = [],
): Record<string, number> {
  const ids = Object.keys(bps);
  const locked = new Set(lockedIds);
  const result: Record<string, number> = {};
  for (const key of ids) result[key] = Math.max(0, Math.round(sanitize(bps[key])));
  if (!(id in result) || locked.has(id)) return result;

  const lockedTotal = ids.reduce((acc, key) => (locked.has(key) ? acc + result[key] : acc), 0);
  const free = Math.max(0, BPS_PER_UNIT - lockedTotal);
  const others = ids.filter((key) => key !== id && !locked.has(key));
  if (others.length === 0) {
    // Nothing else can move, so the only total-preserving value is whatever the locks leave.
    result[id] = free;
    return result;
  }

  const requested = Number.isFinite(newBps) ? Math.round(newBps) : result[id];
  result[id] = Math.min(free, Math.max(0, requested));
  const current = others.map((key) => result[key]);
  const basis = current.some((value) => value > 0) ? current : current.map(() => 1);
  const shares = apportion(basis, free - result[id]);
  others.forEach((key, index) => {
    result[key] = shares[index];
  });
  return result;
}

/**
 * The builder's slider logic: sets the weight of `id` to `newValue` (a fraction) and rescales the
 * other unlocked weights in proportion to their current values so the total stays 100%.
 *
 * - Works in whole basis points (0.01% steps): the result adds up to exactly 10,000 bp whatever
 *   the previous total was, so `fractionToBps` of the values sums to 10,000 with no drift.
 * - Locked weights never move (they are only rounded to the nearest basis point).
 * - `newValue` is clamped to what the locked weights leave available (and to 0 from below).
 * - Other unlocked weights that are all 0 share the remainder equally.
 * - When every other weight is locked the adjusted weight can only take the remaining value.
 * - An unknown or locked `id` returns the weights unchanged.
 */
export function adjustWeight(
  weights: WeightMap,
  id: string,
  newValue: number,
  lockedIds: Iterable<string> = [],
): WeightMap {
  const locked = new Set(lockedIds);
  if (!(id in weights) || locked.has(id)) return { ...weights };
  const bps: Record<string, number> = {};
  for (const key of Object.keys(weights)) bps[key] = fractionToBps(weights[key]);
  const adjusted = adjustWeightBps(bps, id, fractionToBps(newValue), locked);
  const result: WeightMap = {};
  for (const key of Object.keys(adjusted)) result[key] = bpsToFraction(adjusted[key]);
  return result;
}
