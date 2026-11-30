/**
 * Indexator's index calculation engine (the METHODOLOGY layer).
 *
 * Pure maths: no IO, no clock, no imports from outside this directory. The same code runs on the
 * server (computing and caching index values), in scripts, and in the browser (the builder's
 * weight controls and preview). Nothing here returns NaN or Infinity; figures that cannot be
 * computed honestly are `null`.
 *
 * Typical flow
 * ```ts
 * const result = computeIndexSeries(spec, constituentSeries, { includeContributions: true });
 * if (result.points.length > 0) {
 *   const stats = computePerformanceStats(result.points, { returnType: "total", liveFrom });
 *   const chart = slicePeriod(result.points, "1Y");
 *   const sectors = computeExposure(result.currentWeights, sectorById, { maxSlices: 6 });
 *   const movers = computeContributions(result, "1M");
 * }
 * const shown = roundWeightsForDisplay(result.currentWeights); // percentages summing to 100.00
 * ```
 *
 * Conventions: weights and returns are fractions (0.05 = 5%) unless a name says percent or bps;
 * dates are `YYYY-MM-DD` strings; every series is ascending by date.
 */

/* -------------------------------------- types --------------------------------------- */

export type {
  /** A calendar date, `YYYY-MM-DD`. */
  ISODate,
  /** `equal` | `custom` | `market_cap`. */
  WeightingMethod,
  /** `none` | `monthly` | `quarterly` | `semiannual` | `annual`. */
  RebalanceFrequency,
  /** `price` (PR, from `close`) | `total` (TR, from `adjClose`). */
  ReturnType,
  /** One trading day of a security in its own currency. */
  PricePoint,
  /** Units of the index currency per unit of the constituent's currency on a date. */
  FxPoint,
  /** The engine's input for one constituent: prices, FX, shares outstanding. */
  ConstituentSeries,
  /** One index version: method, rebalance frequency and members from `effectiveFrom`. */
  CompositionSegment,
  /** What to compute: base value, start date, currency and the composition segments. */
  IndexSpec,
  /** One day of the index: PR and TR levels. */
  IndexPoint,
  /** An audit-log entry (inception / rebalance / reconstitution / entry) with post-event weights. */
  IndexEvent,
  /** A data problem the calculation worked around, with a message that is safe to show. */
  EngineWarning,
  /** Options of `computeIndexSeries`. */
  ComputeIndexSeriesOptions,
  /** Per-constituent attribution data returned with `includeContributions`. */
  ContributionSeries,
  /** The output of `computeIndexSeries`. */
  IndexSeriesResult,
  /** `1D` | `1W` | `1M` | `3M` | `6M` | `YTD` | `1Y` | `5Y` | `ALL`. */
  PeriodKey,
  /** The output of `computePerformanceStats`. */
  PerformanceStats,
  /** One slice of a sector / country / currency breakdown. */
  ExposureSlice,
  /** One row of a return attribution. */
  ContributionRow,
  /** One dated value of any series. */
  ValuePoint,
  /** Decline from the running peak on a date. */
  DrawdownPoint,
} from "./types";

/* -------------------------------------- series -------------------------------------- */

export {
  /** Computes the PR and TR series, the event log, current weights and warnings of an index. */
  computeIndexSeries,
  /** Longest ordinary market closure in days; shorter gaps are holidays, not missing data. */
  ORDINARY_CLOSURE_DAYS,
  /** Days without a new price after which a held constituent raises `STALE_PRICE` (default). */
  DEFAULT_STALE_AFTER_DAYS,
} from "./series";

/* -------------------------------------- weights ------------------------------------- */

export {
  /** `1 / n` for every id. */
  equalWeights,
  /** Weights proportional to market cap; unknown caps get an equal-weight share. */
  marketCapWeights,
  /** Rescales weights to sum to 1. */
  normalizeWeights,
  /** Checks target weights (count, positivity, sum = 1 ± 1e-6); returns the list of problems. */
  validateTargetWeights,
  /** Largest-remainder rounding to percentages that sum to exactly 100.00. */
  roundWeightsForDisplay,
  /** Largest-remainder rounding to integer basis points that sum to exactly 10,000. */
  roundWeightsToBps,
  /** Slider logic: sets one weight and rescales the other unlocked ones; the total stays 100%. */
  adjustWeight,
  /** `adjustWeight` on integer basis points. */
  adjustWeightBps,
  /** Splits whole units proportionally with the largest-remainder method. */
  apportion,
  /** `0.3333` → `3333`. */
  fractionToBps,
  /** `3333` → `0.3333`. */
  bpsToFraction,
  /** `33.33` → `3333`. */
  percentToBps,
  /** `3333` → `33.33`. */
  bpsToPercent,
  /** `33.33` → `0.3333`, without floating-point drift. */
  percentToFraction,
  /** `0.3333` → `33.33`, rounded to two decimals without floating-point drift. */
  fractionToPercent,
  /** 10,000: basis points in 100%. */
  BPS_PER_UNIT,
  /** 1e-6: accepted distance of a target-weight sum from 1. */
  WEIGHT_SUM_TOLERANCE,
  /** 2: default minimum number of constituents in `validateTargetWeights`. */
  DEFAULT_MIN_CONSTITUENTS,
  /** 50: default maximum number of constituents in `validateTargetWeights`. */
  DEFAULT_MAX_CONSTITUENTS,
} from "./weights";
export type {
  /** Weights as fractions keyed by constituent id. */
  WeightMap,
  /** One problem found by `validateTargetWeights`. */
  WeightIssue,
  /** The kinds of problem `validateTargetWeights` reports. */
  WeightIssueCode,
  /** Limits and tolerance of `validateTargetWeights`. */
  WeightValidationOptions,
  /** Target weights as a map or as a list of `{ id, targetWeight }`. */
  TargetWeightInput,
} from "./weights";

/* --------------------------------------- stats -------------------------------------- */

export {
  /** Period returns, annualised return and volatility, drawdown, best/worst day, live return. */
  computePerformanceStats,
  /** Simple return over one period; `null` when the history is shorter. */
  periodReturn,
  /** The points to draw for a chart period, starting at the period's anchor point. */
  slicePeriod,
  /** Rebases PR and TR so the first point equals `base` (100). */
  rebase,
  /** Rebases a plain list of values so the first equals `base` (100). */
  rebaseValues,
  /** Decline from the running peak on every date. */
  drawdownSeries,
  /** Correlation of daily returns of two series on overlapping dates. */
  correlation,
  /** Beta of a series against a benchmark on overlapping dates. */
  beta,
  /** Largest-triangle-three-buckets downsampling for sparklines. */
  downsample,
  /** PR or TR levels as a plain `{ date, value }` series. */
  toValueSeries,
  /** `true` when a date falls before the live inception (hypothetical backtest). */
  isBacktestDate,
  /** 252: annualisation factor for daily volatility. */
  TRADING_DAYS_PER_YEAR,
  /** 20: daily returns needed for volatility, correlation and beta. */
  MIN_VOLATILITY_OBSERVATIONS,
} from "./stats";

/* ------------------------------ exposures and overlap ------------------------------- */

export {
  /** Groups weights by an attribute (sector, country, …) into slices that sum to 1. */
  computeExposure,
  /** Key of the merged "Other" slice. */
  OTHER_EXPOSURE_KEY,
  /** Key of the slice for constituents without an attribute value. */
  UNKNOWN_EXPOSURE_KEY,
} from "./exposures";
export type {
  /** Where `computeExposure` reads each constituent's attribute from. */
  AttributeLookup,
  /** `maxSlices`, labels and `labelFor` of `computeExposure`. */
  ExposureOptions,
} from "./exposures";

export {
  /** `Σ min(w_a, w_b)`: 0 = nothing in common, 1 = identical. */
  weightOverlap,
  /** The constituents two indices share, with both weights. */
  sharedConstituents,
} from "./overlap";
export type {
  /** A constituent held by both indices. */
  SharedConstituent,
} from "./overlap";

/* ----------------------------------- contributions ---------------------------------- */

export {
  /** Per-constituent attribution of the index's total return over a period. */
  computeContributions,
} from "./contributions";
export type {
  /** An explicit `{ from, to }` period for `computeContributions`. */
  ContributionRange,
} from "./contributions";

/* ------------------------------------ methodology ----------------------------------- */

export {
  /** The plain-English methodology of an index, generated from its actual parameters. */
  describeMethodology,
} from "./methodology";
export type {
  /** The parameters `describeMethodology` turns into text. */
  MethodologyInput,
  /** Summary, ten sections and the standing disclaimer. */
  MethodologyDescription,
  /** One titled section: paragraphs plus optional formulas and bullets. */
  MethodologySection,
  /** The ids of the ten sections. */
  MethodologySectionId,
} from "./methodology";
