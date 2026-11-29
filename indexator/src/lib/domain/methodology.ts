/**
 * Methodology vocabulary: the option lists behind the builder's weighting / rebalancing / return
 * choices, with the labels and one-line explanations shown to users. The types themselves are
 * defined by the engine (`lib/engine/types`); the lists here are compile-time checked to cover them.
 */

import type { PeriodKey, RebalanceFrequency, ReturnType, WeightingMethod } from "../engine/types";
import { allOf } from "./exhaustive";

export type { PeriodKey, RebalanceFrequency, ReturnType, WeightingMethod } from "../engine/types";

export interface MethodologyOption<Id extends string> {
  id: Id;
  label: string;
  /** Short form for dense UI (table cells, chips). */
  shortLabel: string;
  /** One sentence, plain language. */
  description: string;
}

/* ---------------------------------- weighting ---------------------------------- */

export const WEIGHTING_METHOD_IDS = allOf<WeightingMethod>()(["equal", "custom", "market_cap"]);

/** Equal weighting is the default: the simplest choice and the one the builder starts with. */
export const DEFAULT_WEIGHTING_METHOD: WeightingMethod = "equal";

export const WEIGHTING_METHODS: Record<WeightingMethod, MethodologyOption<WeightingMethod>> = {
  equal: {
    id: "equal",
    label: "Equal weight",
    shortLabel: "Equal",
    description: "Every company gets the same weight. Simple, and no single stock dominates.",
  },
  custom: {
    id: "custom",
    label: "Custom weight",
    shortLabel: "Custom",
    description: "You set each company's percentage yourself. The weights must add up to 100%.",
  },
  market_cap: {
    id: "market_cap",
    label: "Market cap weight",
    shortLabel: "Market cap",
    description:
      "Bigger companies get bigger weights, in proportion to their market capitalization.",
  },
};

/** The weighting methods in display order, for pickers. */
export const WEIGHTING_METHOD_OPTIONS = WEIGHTING_METHOD_IDS.map((id) => WEIGHTING_METHODS[id]);

/* --------------------------------- rebalancing --------------------------------- */

export const REBALANCE_FREQUENCY_IDS = allOf<RebalanceFrequency>()([
  "none",
  "monthly",
  "quarterly",
  "semiannual",
  "annual",
]);

export const DEFAULT_REBALANCE_FREQUENCY: RebalanceFrequency = "quarterly";

export const REBALANCE_FREQUENCIES: Record<
  RebalanceFrequency,
  MethodologyOption<RebalanceFrequency>
> = {
  none: {
    id: "none",
    label: "Never (buy and hold)",
    shortLabel: "Never",
    description: "Weights are set once at the start and then drift with prices.",
  },
  monthly: {
    id: "monthly",
    label: "Monthly",
    shortLabel: "Monthly",
    description: "Weights are reset to target at the close of the last trading day of each month.",
  },
  quarterly: {
    id: "quarterly",
    label: "Quarterly",
    shortLabel: "Quarterly",
    description:
      "Weights are reset to target at the close of the last trading day of each quarter.",
  },
  semiannual: {
    id: "semiannual",
    label: "Twice a year",
    shortLabel: "Semiannual",
    description:
      "Weights are reset to target at the close of the last trading day of June and of December.",
  },
  annual: {
    id: "annual",
    label: "Yearly",
    shortLabel: "Annual",
    description: "Weights are reset to target at the close of the last trading day of each year.",
  },
};

/** The rebalance frequencies in display order, for pickers. */
export const REBALANCE_FREQUENCY_OPTIONS = REBALANCE_FREQUENCY_IDS.map(
  (id) => REBALANCE_FREQUENCIES[id],
);

/* --------------------------------- return types -------------------------------- */

export const RETURN_TYPE_IDS = allOf<ReturnType>()(["total", "price"]);

export const DEFAULT_RETURN_TYPE: ReturnType = "total";

export const RETURN_TYPES: Record<ReturnType, MethodologyOption<ReturnType>> = {
  total: {
    id: "total",
    label: "Total return",
    shortLabel: "TR",
    description: "Price changes plus dividends, reinvested in the company that paid them.",
  },
  price: {
    id: "price",
    label: "Price return",
    shortLabel: "PR",
    description: "Price changes only. Dividends are left out.",
  },
};

/** Total return first: it is the default view. */
export const RETURN_TYPE_OPTIONS = RETURN_TYPE_IDS.map((id) => RETURN_TYPES[id]);

/* ----------------------------------- periods ----------------------------------- */

/** In display order (the chart's range selector). */
export const PERIOD_KEYS = allOf<PeriodKey>()([
  "1D",
  "1W",
  "1M",
  "3M",
  "6M",
  "YTD",
  "1Y",
  "5Y",
  "ALL",
]);

/** Chart range selected when a page first loads. */
export const DEFAULT_PERIOD: PeriodKey = "1Y";

export const PERIOD_LABELS: Record<PeriodKey, { short: string; long: string }> = {
  "1D": { short: "1D", long: "1 day" },
  "1W": { short: "1W", long: "1 week" },
  "1M": { short: "1M", long: "1 month" },
  "3M": { short: "3M", long: "3 months" },
  "6M": { short: "6M", long: "6 months" },
  YTD: { short: "YTD", long: "Year to date" },
  "1Y": { short: "1Y", long: "1 year" },
  "5Y": { short: "5Y", long: "5 years" },
  ALL: { short: "All", long: "Since start" },
};

export function isPeriodKey(value: unknown): value is PeriodKey {
  return typeof value === "string" && (PERIOD_KEYS as readonly string[]).includes(value);
}

/* -------------------------- index type, visibility, status ---------------------- */

export const INDEX_TYPES = ["curated", "rules_based"] as const;
export type IndexType = (typeof INDEX_TYPES)[number];

export const INDEX_TYPE_LABELS: Record<IndexType, { label: string; description: string }> = {
  curated: {
    label: "Curated",
    description: "A basket of companies picked by hand by its creator.",
  },
  rules_based: {
    label: "Rules-based",
    description:
      "Members are selected by explicit, auditable criteria, each backed by a cited source.",
  },
};

/** `private` = visible to the owner only. A `draft` is owner-only whatever its visibility. */
export const INDEX_VISIBILITIES = ["public", "private"] as const;
export type IndexVisibility = (typeof INDEX_VISIBILITIES)[number];

export const INDEX_STATUSES = ["draft", "published"] as const;
export type IndexStatus = (typeof INDEX_STATUSES)[number];

/* ---------------------------------- constants ---------------------------------- */

/** Index level on the effective start date. */
export const BASE_INDEX_VALUE = 1000;

/** A basket needs at least two companies to be published; a draft may hold fewer. */
export const MIN_CONSTITUENTS = 2;
export const MAX_CONSTITUENTS = 100;

/** Stored target weights are fractions; their sum may differ from 1 by at most this much. */
export const WEIGHT_SUM_TOLERANCE = 1e-6;

/** `true` when fractional weights add up to 100% within `WEIGHT_SUM_TOLERANCE`. */
export function weightsSumToOne(weights: readonly number[]): boolean {
  if (weights.length === 0) return false;
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return Math.abs(total - 1) <= WEIGHT_SUM_TOLERANCE;
}
