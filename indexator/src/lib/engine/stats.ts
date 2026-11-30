/**
 * Performance statistics of a computed series: period returns, annualised figures, drawdowns and
 * comparisons against a benchmark. Every function is pure, never returns NaN or Infinity, and
 * returns `null` instead of a number whenever the history is too short to compute it honestly.
 */

import { addYears, lookbackDate, yearFraction } from "./dates";
import type {
  DrawdownPoint,
  IndexPoint,
  ISODate,
  PerformanceStats,
  PeriodKey,
  ReturnType,
  ValuePoint,
} from "./types";

/** Annualisation factor for daily volatility. */
export const TRADING_DAYS_PER_YEAR = 252;

/** Daily returns needed before volatility, correlation or beta are reported. */
export const MIN_VOLATILITY_OBSERVATIONS = 20;

const ALL_PERIODS: readonly PeriodKey[] = ["1D", "1W", "1M", "3M", "6M", "YTD", "1Y", "5Y", "ALL"];

function isUsable(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function levelOf(point: IndexPoint, returnType: ReturnType): number {
  return returnType === "price" ? point.pr : point.tr;
}

/** A simple return, or `null` when either level is unusable. `-0` is normalised to `0`. */
function simpleReturn(from: number, to: number): number | null {
  if (!isUsable(from) || !Number.isFinite(to)) return null;
  const value = to / from - 1;
  return Number.isFinite(value) ? value + 0 : null;
}

/** Index of the last row dated on or before `date`; -1 when there is none. Rows are ascending. */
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
 * `true` when a value dated `date` belongs to the hypothetical backtest rather than to live
 * tracking: everything before the live inception `liveFrom`, or everything when there is none.
 */
export function isBacktestDate(date: ISODate, liveFrom: ISODate | null | undefined): boolean {
  return liveFrom === null || liveFrom === undefined || date < liveFrom;
}

/** The PR or TR levels of an index as a plain dated series (for `correlation`, `beta`, charts). */
export function toValueSeries(points: readonly IndexPoint[], returnType: ReturnType): ValuePoint[] {
  return points.map((point) => ({ date: point.date, value: levelOf(point, returnType) }));
}

/**
 * The points to draw for a chart period ending at the last point on or before `asOf` (default: the
 * last point). The slice starts at the period's anchor — the last point on or before the look-back
 * date — so the change from the first to the last drawn point equals `periodReturn`. When the
 * history is shorter than the period, everything up to the end point is returned.
 */
export function slicePeriod<Point extends { date: ISODate }>(
  points: readonly Point[],
  period: PeriodKey,
  asOf?: ISODate,
): Point[] {
  const end = asOf === undefined ? points.length - 1 : lastIndexOnOrBefore(points, asOf);
  if (end < 0) return [];
  const lookback = lookbackDate(period, points[end].date);
  const anchor = lookback === null ? 0 : lastIndexOnOrBefore(points, lookback);
  return points.slice(Math.max(anchor, 0), end + 1);
}

/**
 * Simple return over a period ending at the last point (or the last point on or before `asOf`):
 * the end value against the last value on or before the look-back date (`1M` = same day last
 * month, `YTD` = 31 December of the previous year, …; `ALL` = the first point).
 *
 * `null` when the history does not reach back to the look-back date, or has fewer than two points.
 */
export function periodReturn(
  points: readonly IndexPoint[],
  period: PeriodKey,
  returnType: ReturnType,
  asOf?: ISODate,
): number | null {
  const end = asOf === undefined ? points.length - 1 : lastIndexOnOrBefore(points, asOf);
  if (end < 1) return null;
  const lookback = lookbackDate(period, points[end].date);
  const anchor = lookback === null ? 0 : lastIndexOnOrBefore(points, lookback);
  if (anchor < 0 || anchor >= end) return null;
  return simpleReturn(levelOf(points[anchor], returnType), levelOf(points[end], returnType));
}

/**
 * Rebases both series so the first point equals `base` (100 by default), for drawing several
 * indices on one chart. Slice the series to a common start date first.
 */
export function rebase(points: readonly IndexPoint[], base = 100): IndexPoint[] {
  if (points.length === 0) return [];
  const { pr, tr } = points[0];
  if (!isUsable(pr) || !isUsable(tr)) return points.map((point) => ({ ...point }));
  return points.map((point) => ({
    date: point.date,
    // Multiply first: 2750 × 100 / 2500 is exactly 110, (2750 / 2500) × 100 is not.
    pr: (point.pr * base) / pr,
    tr: (point.tr * base) / tr,
  }));
}

/** `rebase` for a plain list of values: scales them so the first equals `base`. */
export function rebaseValues(values: readonly number[], base = 100): number[] {
  if (values.length === 0) return [];
  const first = values[0];
  if (!isUsable(first)) return [...values];
  return values.map((value) => (value * base) / first);
}

/** Decline from the running peak on every date (0 at a new high, negative below it). */
export function drawdownSeries(
  points: readonly IndexPoint[],
  returnType: ReturnType,
): DrawdownPoint[] {
  let peak = 0;
  return points.map((point) => {
    const level = levelOf(point, returnType);
    if (isUsable(level) && level > peak) peak = level;
    const drawdown = peak > 0 && isUsable(level) ? level / peak - 1 : 0;
    return { date: point.date, drawdown: Math.min(0, drawdown) + 0 };
  });
}

function sampleStandardDeviation(values: readonly number[]): number {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const squares = values.reduce((sum, value) => sum + (value - mean) ** 2, 0);
  return Math.sqrt(squares / (values.length - 1));
}

/**
 * Summary statistics of one series (PR or TR, chosen with `returnType`).
 *
 * - `returns`: `periodReturn` for every period; `null` when the history is shorter.
 * - `annualizedReturn`: compound annual growth rate over the whole history, only when it spans at
 *   least one year. Years are counted as whole anniversaries plus the elapsed share of the next.
 * - `annualizedVolatility`: sample standard deviation of daily log returns × √252, only with at
 *   least 20 daily returns.
 * - `maxDrawdown`: the largest peak-to-trough decline (≤ 0); `bestDay` / `worstDay`: the largest
 *   and smallest one-day simple return. All `null` with fewer than two points.
 * - `liveReturn`: the return since the live inception — the end value against the last value on
 *   or before `liveFrom` (the close of the publish day; the first point when the series starts
 *   later). `null` without `liveFrom` or when no point is dated after it.
 *
 * @throws RangeError when `points` is empty: an empty series has no "as of" date or value. Check
 *   `points.length` first and show "No verified track record yet" instead.
 */
export function computePerformanceStats(
  points: readonly IndexPoint[],
  opts: { returnType: ReturnType; liveFrom?: ISODate | null },
): PerformanceStats {
  if (points.length === 0) {
    throw new RangeError("computePerformanceStats needs at least one point.");
  }
  const { returnType } = opts;
  const first = points[0];
  const last = points[points.length - 1];
  const levels = points.map((point) => levelOf(point, returnType));
  const lastLevel = levels[levels.length - 1];

  const returns = {} as Record<PeriodKey, number | null>;
  for (const period of ALL_PERIODS) returns[period] = periodReturn(points, period, returnType);

  let annualizedReturn: number | null = null;
  if (first.date <= addYears(last.date, -1) && isUsable(levels[0]) && isUsable(lastLevel)) {
    const growth = (lastLevel / levels[0]) ** (1 / yearFraction(first.date, last.date)) - 1;
    annualizedReturn = Number.isFinite(growth) ? growth + 0 : null;
  }

  const logReturns: number[] = [];
  let bestDay: PerformanceStats["bestDay"] = null;
  let worstDay: PerformanceStats["worstDay"] = null;
  let maxDrawdown: number | null = null;
  let peak = isUsable(levels[0]) ? levels[0] : 0;
  let comparable = true;
  for (let i = 1; i < points.length; i += 1) {
    const ret = simpleReturn(levels[i - 1], levels[i]);
    if (ret === null || !isUsable(levels[i])) {
      comparable = false;
      continue;
    }
    logReturns.push(Math.log(levels[i] / levels[i - 1]));
    if (bestDay === null || ret > bestDay.ret) bestDay = { date: points[i].date, ret };
    if (worstDay === null || ret < worstDay.ret) worstDay = { date: points[i].date, ret };
    if (levels[i] > peak) peak = levels[i];
    const drawdown = Math.min(0, levels[i] / peak - 1) + 0;
    if (maxDrawdown === null || drawdown < maxDrawdown) maxDrawdown = drawdown;
  }

  let annualizedVolatility: number | null = null;
  if (comparable && logReturns.length >= MIN_VOLATILITY_OBSERVATIONS) {
    const volatility = sampleStandardDeviation(logReturns) * Math.sqrt(TRADING_DAYS_PER_YEAR);
    annualizedVolatility = Number.isFinite(volatility) ? volatility : null;
  }

  let liveReturn: number | null = null;
  const liveFrom = opts.liveFrom;
  if (liveFrom !== null && liveFrom !== undefined && last.date > liveFrom) {
    const anchor = Math.max(0, lastIndexOnOrBefore(points, liveFrom));
    if (anchor < points.length - 1) liveReturn = simpleReturn(levels[anchor], lastLevel);
  }

  return {
    asOf: last.date,
    value: lastLevel,
    returns,
    annualizedReturn,
    annualizedVolatility,
    maxDrawdown,
    bestDay,
    worstDay,
    liveReturn,
  };
}

/**
 * Simple returns of two series between consecutive dates present in **both** (so different
 * holiday calendars never pair a one-day move with a multi-day move).
 */
function pairedReturns(
  a: readonly ValuePoint[],
  b: readonly ValuePoint[],
): { x: number[]; y: number[] } {
  const x: number[] = [];
  const y: number[] = [];
  let i = 0;
  let j = 0;
  let previous: { a: number; b: number } | null = null;
  while (i < a.length && j < b.length) {
    if (a[i].date < b[j].date) i += 1;
    else if (a[i].date > b[j].date) j += 1;
    else {
      const current = { a: a[i].value, b: b[j].value };
      if (isUsable(current.a) && isUsable(current.b)) {
        if (previous !== null) {
          x.push(current.a / previous.a - 1);
          y.push(current.b / previous.b - 1);
        }
        previous = current;
      }
      i += 1;
      j += 1;
    }
  }
  return { x, y };
}

function moments(x: readonly number[], y: readonly number[]) {
  const n = x.length;
  const meanX = x.reduce((sum, value) => sum + value, 0) / n;
  const meanY = y.reduce((sum, value) => sum + value, 0) / n;
  let covariance = 0;
  let varianceX = 0;
  let varianceY = 0;
  for (let i = 0; i < n; i += 1) {
    covariance += (x[i] - meanX) * (y[i] - meanY);
    varianceX += (x[i] - meanX) ** 2;
    varianceY += (y[i] - meanY) ** 2;
  }
  return { covariance, varianceX, varianceY };
}

/**
 * Pearson correlation (-1…1) of the daily returns of two series on their overlapping dates.
 * `null` with fewer than 20 paired returns or when either series does not move.
 */
export function correlation(a: readonly ValuePoint[], b: readonly ValuePoint[]): number | null {
  const { x, y } = pairedReturns(a, b);
  if (x.length < MIN_VOLATILITY_OBSERVATIONS) return null;
  const { covariance, varianceX, varianceY } = moments(x, y);
  const denominator = Math.sqrt(varianceX * varianceY);
  if (!(denominator > 0)) return null;
  const value = covariance / denominator;
  return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) + 0 : null;
}

/**
 * Beta of `series` against `benchmark`: covariance of their daily returns on overlapping dates
 * divided by the variance of the benchmark's. `null` with fewer than 20 paired returns or when the
 * benchmark does not move.
 */
export function beta(
  series: readonly ValuePoint[],
  benchmark: readonly ValuePoint[],
): number | null {
  const { x, y } = pairedReturns(series, benchmark);
  if (x.length < MIN_VOLATILITY_OBSERVATIONS) return null;
  const { covariance, varianceY } = moments(x, y);
  if (!(varianceY > 0)) return null;
  const value = covariance / varianceY;
  return Number.isFinite(value) ? value + 0 : null;
}

/**
 * Reduces a list of values to at most `n` for a sparkline with the largest-triangle-three-buckets
 * method, which keeps the visual shape (peaks and troughs) far better than taking every k-th
 * value. The first and last values are always kept; non-finite values are dropped first. Returns a
 * copy when there are already `n` values or fewer.
 */
export function downsample(values: readonly number[], n: number): number[] {
  const data = values.filter((value) => Number.isFinite(value));
  const target = Math.floor(n);
  if (!(target > 0)) return [];
  if (data.length <= target) return data;
  if (target === 1) return [data[data.length - 1]];
  if (target === 2) return [data[0], data[data.length - 1]];

  const bucket = (data.length - 2) / (target - 2);
  const sampled = [data[0]];
  let selected = 0;
  for (let i = 0; i < target - 2; i += 1) {
    const start = Math.floor(i * bucket) + 1;
    const end = Math.floor((i + 1) * bucket) + 1;
    const nextEnd = Math.min(Math.floor((i + 2) * bucket) + 1, data.length);

    let meanX = 0;
    let meanY = 0;
    for (let j = end; j < nextEnd; j += 1) {
      meanX += j;
      meanY += data[j];
    }
    meanX /= nextEnd - end;
    meanY /= nextEnd - end;

    let best = start;
    let bestArea = -1;
    for (let j = start; j < end; j += 1) {
      const area = Math.abs(
        (selected - meanX) * (data[j] - data[selected]) - (selected - j) * (meanY - data[selected]),
      );
      if (area > bestArea) {
        bestArea = area;
        best = j;
      }
    }
    sampled.push(data[best]);
    selected = best;
  }
  sampled.push(data[data.length - 1]);
  return sampled;
}
