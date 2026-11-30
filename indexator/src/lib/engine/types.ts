/**
 * Type contracts of the index calculation engine (METHODOLOGY layer).
 *
 * This file is types only and imports nothing: the engine is pure maths with no IO, so it can be
 * tested against hand-computed sample data and reused on the server, in scripts and in the builder
 * preview alike.
 */

/** A calendar date in `YYYY-MM-DD` form. Compares correctly as a plain string. */
export type ISODate = string;

/** How target weights are derived at every rebalance / reconstitution event. */
export type WeightingMethod = "equal" | "custom" | "market_cap";

/** When the holdings are reset to their target weights. `none` = buy and hold (weights drift). */
export type RebalanceFrequency = "none" | "monthly" | "quarterly" | "semiannual" | "annual";

/** `price` = PR, computed from `close`. `total` = TR, computed from `adjClose` (dividends reinvested). */
export type ReturnType = "price" | "total";

/** One trading day of a security, in the security's own (local) currency. */
export interface PricePoint {
  date: ISODate;
  /** Split-adjusted price. Drives the price-return series. */
  close: number;
  /** Split- and dividend-adjusted price. Drives the total-return series. */
  adjClose: number;
}

/** Units of the index currency per 1 unit of the constituent's currency on `date`. */
export interface FxPoint {
  date: ISODate;
  rate: number;
}

/** Everything the engine needs to know about one constituent. */
export interface ConstituentSeries {
  /** Stable identifier (the security id); the same id is used in `CompositionSegment.members`. */
  id: string;
  /**
   * Display name used in warnings and event notes (e.g. the ticker or company name). Falls back to
   * `id` when omitted.
   */
  label?: string;
  /** Trading currency of `prices`. */
  currency: string;
  /** Ascending by date. May have gaps (different holiday calendars); the engine forward-fills. */
  prices: PricePoint[];
  /** Needed for `market_cap` weighting only. `null`/missing produces a `MISSING_SHARES` warning. */
  sharesOutstanding?: number | null;
  /**
   * Conversion into the index currency, ascending by date. Omit when `currency` already equals the
   * index currency. Missing for a foreign-currency constituent produces a `MISSING_FX` warning.
   */
  fx?: FxPoint[];
}

/**
 * One index version: a methodology + membership that applies from the first trading day on or
 * after `effectiveFrom` until the next segment takes over (a reconstitution).
 */
export interface CompositionSegment {
  effectiveFrom: ISODate;
  method: WeightingMethod;
  rebalance: RebalanceFrequency;
  /** `targetWeight` is a fraction (0..1) and is required for the `custom` method only. */
  members: { id: string; targetWeight?: number }[];
}

export interface IndexSpec {
  /** Index level on the effective start date (1,000 by convention). */
  baseValue: number;
  /** Requested backtest start. The effective start may be later (see `START_CLAMPED`). */
  startDate: ISODate;
  /** Last date to compute, inclusive. Defaults to the last date present in the price data. */
  endDate?: ISODate;
  /** Currency the index is expressed in. */
  currency: string;
  /** Ascending by `effectiveFrom`; at least one. */
  segments: CompositionSegment[];
  /**
   * Live inception (the publish date). Values before it are a hypothetical backtest, values from
   * it onwards are live tracking. `null`/missing = the whole series is a backtest.
   */
  liveFrom?: ISODate | null;
}

/** One day of the computed index: price-return and total-return levels. */
export interface IndexPoint {
  date: ISODate;
  pr: number;
  tr: number;
}

/** An entry of the audit log: what happened to the holdings on a given date and the resulting weights. */
export interface IndexEvent {
  date: ISODate;
  /**
   * `inception` = first computed day, `rebalance` = scheduled reset to target weights,
   * `reconstitution` = a new segment took over, `entry` = a late entrant joined outside a rebalance.
   */
  type: "inception" | "rebalance" | "reconstitution" | "entry";
  /** Weights (fractions summing to 1) right after the event, keyed by constituent id. */
  weights: Record<string, number>;
  note?: string;
}

export interface EngineWarning {
  /**
   * - `LATE_ENTRY`: a constituent had no price when its composition took effect and joined later
   *   (or is still waiting for the next scheduled rebalance).
   * - `NO_DATA`: a constituent (or, without `securityId`, the whole index) has no usable price.
   * - `SHORT_HISTORY`: the series has a single point, so no return can be calculated yet.
   * - `START_CLAMPED`: price data starts well after the requested start date.
   * - `MISSING_FX`: a foreign-currency constituent has no exchange rates and is left out.
   * - `MISSING_SHARES`: a market-cap weighted constituent has no share count.
   * - `STALE_PRICE`: a held constituent stopped trading; its last price is carried forward.
   */
  code:
    | "LATE_ENTRY"
    | "NO_DATA"
    | "SHORT_HISTORY"
    | "START_CLAMPED"
    | "MISSING_FX"
    | "MISSING_SHARES"
    | "STALE_PRICE";
  /** Human-readable, safe to show in the UI. */
  message: string;
  securityId?: string;
  date?: ISODate;
}

/** Options of `computeIndexSeries`. */
export interface ComputeIndexSeriesOptions {
  /** Also return `IndexSeriesResult.contributions` (costs two numbers per constituent per day). */
  includeContributions?: boolean;
  /**
   * Calendar days without a new price after which a held constituent raises `STALE_PRICE`.
   * Defaults to 10, the longest ordinary market closure (e.g. Golden Week).
   */
  staleAfterDays?: number;
}

/**
 * Per-constituent attribution data on the total-return basis. Every array is aligned with
 * `IndexSeriesResult.points` (same length, same dates). Feed it to `computeContributions`.
 */
export interface ContributionSeries {
  /**
   * Cumulative contribution to the TR index level since the effective start, in index points.
   * On every date the values of all constituents add up to `tr - baseValue`.
   */
  cumulative: Record<string, number[]>;
  /** Close-of-day TR weight (after any event of that day), as a fraction; 0 while not held. */
  weights: Record<string, number[]>;
}

export interface IndexSeriesResult {
  /** Ascending by date; empty when no constituent has any price in range. */
  points: IndexPoint[];
  /** First date on or after `startDate` on which at least one constituent has a price. */
  effectiveStart: ISODate | null;
  events: IndexEvent[];
  /**
   * Drifted weights (fractions summing to 1, TR basis) on the last computed date, keyed by
   * constituent id. Lists every member of the current composition; a member that has not entered
   * yet (late entrant) has weight 0.
   */
  currentWeights: Record<string, number>;
  warnings: EngineWarning[];
  /** Only present when `includeContributions` was requested and the series is not empty. */
  contributions?: ContributionSeries;
}

/** One dated value of any series (an index level, a benchmark level, a price). */
export interface ValuePoint {
  date: ISODate;
  value: number;
}

/** Decline from the running peak on `date` as a non-positive fraction (-0.25 = 25% below the peak). */
export interface DrawdownPoint {
  date: ISODate;
  drawdown: number;
}

export type PeriodKey = "1D" | "1W" | "1M" | "3M" | "6M" | "YTD" | "1Y" | "5Y" | "ALL";

/**
 * Summary statistics of one series (PR or TR). Every figure is `null` when the history is too
 * short to compute it honestly; nothing is extrapolated.
 */
export interface PerformanceStats {
  /** Date of the last point. */
  asOf: ISODate;
  /** Index level on `asOf`. */
  value: number;
  /** Simple returns as fractions (0.05 = +5%). `null` when history is shorter than the period. */
  returns: Record<PeriodKey, number | null>;
  annualizedReturn: number | null;
  annualizedVolatility: number | null;
  /** Largest peak-to-trough decline as a negative fraction (-0.25 = -25%). */
  maxDrawdown: number | null;
  bestDay: { date: ISODate; ret: number } | null;
  worstDay: { date: ISODate; ret: number } | null;
  /** Return since `liveFrom`; `null` when the index has no live history yet. */
  liveReturn: number | null;
}

/** One slice of a sector / country / currency breakdown. Weights are fractions summing to 1. */
export interface ExposureSlice {
  key: string;
  label: string;
  weight: number;
}

/** A constituent's share of the index return over a period (weight x return attribution). */
export interface ContributionRow {
  id: string;
  /** Weight at the start of the period, as a fraction. */
  weight: number;
  /** Mean start-of-day weight over the days of the period, as a fraction. */
  averageWeight: number;
  /** Weight at the end of the period, as a fraction. */
  endWeight: number;
  /**
   * The constituent's own total return (in the index currency) over the days of the period on
   * which it was held; `null` when it was not held on any of them.
   */
  periodReturn: number | null;
  /**
   * Contribution to the index return, as a fraction of the index level at the start of the period.
   * The contributions of all rows add up to the index's total return over the period.
   */
  contribution: number | null;
}
