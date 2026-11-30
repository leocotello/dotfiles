/**
 * Exposure breakdowns: how the weight of an index is distributed over an attribute of its
 * constituents (sector, country, currency, exchange, …).
 */

import type { ExposureSlice } from "./types";
import type { WeightMap } from "./weights";

/** Key of the slice that collects everything beyond `maxSlices`. */
export const OTHER_EXPOSURE_KEY = "other";

/** Key of the slice for constituents without a value for the attribute. */
export const UNKNOWN_EXPOSURE_KEY = "unknown";

/** The attribute value of each constituent: a map, a `Map`, or a lookup function. */
export type AttributeLookup =
  | Readonly<Record<string, string | null | undefined>>
  | ReadonlyMap<string, string | null | undefined>
  | ((id: string) => string | null | undefined);

export interface ExposureOptions {
  /**
   * Largest number of slices to return. When there are more distinct values, the smallest are
   * merged into one "Other" slice (which counts towards the limit). No limit by default.
   */
  maxSlices?: number;
  /** Label of the merged slice. Default `Other`. */
  otherLabel?: string;
  /** Label for constituents without a value. Default `Unclassified`. */
  unknownLabel?: string;
  /** Turns an attribute value into its display label (e.g. `US` → `United States`). */
  labelFor?: (key: string) => string;
}

function lookup(attributeById: AttributeLookup, id: string): string | null | undefined {
  if (typeof attributeById === "function") return attributeById(id);
  if (attributeById instanceof Map) return attributeById.get(id);
  const record = attributeById as Readonly<Record<string, string | null | undefined>>;
  return Object.prototype.hasOwnProperty.call(record, id) ? record[id] : undefined;
}

/**
 * Groups weights by an attribute and returns one slice per distinct value, largest first (ties in
 * label order), with the merged "Other" slice always last. Slice weights are fractions of the
 * total positive weight, so they sum to 1 even when the input does not; empty when no weight is
 * positive. Constituents without a value are grouped under `UNKNOWN_EXPOSURE_KEY`.
 *
 * The third argument is either the options or, as a shorthand, just the `labelFor` function.
 */
export function computeExposure(
  weights: WeightMap,
  attributeById: AttributeLookup,
  options: ExposureOptions | ((key: string) => string) = {},
): ExposureSlice[] {
  const settings: ExposureOptions = typeof options === "function" ? { labelFor: options } : options;
  const totals = new Map<string, number>();
  let total = 0;
  for (const id of Object.keys(weights)) {
    const weight = weights[id];
    if (!Number.isFinite(weight) || weight <= 0) continue;
    const value = lookup(attributeById, id);
    const key = typeof value === "string" && value.trim() !== "" ? value : UNKNOWN_EXPOSURE_KEY;
    totals.set(key, (totals.get(key) ?? 0) + weight);
    total += weight;
  }
  if (total <= 0) return [];

  const slices: ExposureSlice[] = [...totals].map(([key, weight]) => ({
    key,
    label:
      key === UNKNOWN_EXPOSURE_KEY
        ? (settings.unknownLabel ?? "Unclassified")
        : (settings.labelFor?.(key) ?? key),
    weight: weight / total,
  }));
  slices.sort((a, b) =>
    b.weight !== a.weight
      ? b.weight - a.weight
      : a.label < b.label
        ? -1
        : a.label > b.label
          ? 1
          : 0,
  );

  const limit = settings.maxSlices;
  if (limit === undefined || !(limit >= 1) || slices.length <= Math.floor(limit)) return slices;
  const kept = slices.slice(0, Math.floor(limit) - 1);
  const rest = slices.slice(Math.floor(limit) - 1);
  kept.push({
    key: OTHER_EXPOSURE_KEY,
    label: settings.otherLabel ?? "Other",
    weight: rest.reduce((sum, slice) => sum + slice.weight, 0),
  });
  return kept;
}
