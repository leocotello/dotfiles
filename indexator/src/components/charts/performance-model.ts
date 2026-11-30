/**
 * The data side of `PerformanceChart`: which periods have data, the window of every series, the
 * percent rebasing and the per-date lookup the crosshair uses. Pure functions, unit-tested.
 */

import { bisector } from "d3-array";

import { slicePeriod } from "@/lib/engine";
import type { ISODate, PeriodKey, ValuePoint } from "@/lib/engine/types";
import { lookbackDate, toISODate } from "@/lib/utils/dates";
import { formatDate } from "@/lib/utils/format";

import { assignChartColors, SERIES_DASHES, type ChartColor } from "./colors";
import { PERIOD_PHRASE } from "./format";

export const PERIODS: readonly PeriodKey[] = [
  "1D",
  "1W",
  "1M",
  "3M",
  "6M",
  "YTD",
  "1Y",
  "5Y",
  "ALL",
];

/** One intraday observation: an ISO date-time string or epoch milliseconds. */
export interface IntradayPoint {
  time: string | number;
  value: number;
}

export interface PerformanceSeries {
  /** Stable id (index slug, benchmark id). Colours follow it. */
  id: string;
  label: string;
  /** Palette step; assigned in series order when omitted. Use `muted` for a benchmark. */
  color?: ChartColor;
  /** Daily values, oldest first. */
  points: readonly ValuePoint[];
  /**
   * Intraday values for the `1D` view, oldest first. Start with the previous close so the change
   * is measured against it.
   */
  intraday?: readonly IntradayPoint[];
  /** Draw with a dashed stroke (identity without colour). */
  dashed?: boolean;
  /**
   * Live-tracking start of this series: earlier values are a hypothetical backtest. `undefined`
   * = not applicable (a benchmark); `null` = never published, all backtest.
   */
  liveFrom?: ISODate | null;
}

export interface WindowPoint {
  /** Epoch ms (UTC midnight for daily points). */
  t: number;
  date: ISODate;
  value: number;
  /** Change against the first point of the window, as a fraction. */
  change: number;
  /** The y value drawn: `value` in level mode, `change` in percent mode. */
  y: number;
  backtest: boolean;
}

export interface WindowSeries {
  id: string;
  label: string;
  color: ChartColor;
  dash: string;
  liveFrom: ISODate | null | undefined;
  points: WindowPoint[];
}

export interface PeriodAvailability {
  period: PeriodKey;
  available: boolean;
  /** Why it is unavailable, in one sentence. */
  reason: string | null;
}

export function dayMs(date: ISODate): number {
  return Date.parse(`${date}T00:00:00Z`);
}

function timeMs(time: string | number): number {
  return typeof time === "number" ? time : Date.parse(time);
}

function isBacktest(date: ISODate, liveFrom: ISODate | null | undefined): boolean {
  if (liveFrom === undefined) return false;
  return liveFrom === null || date < liveFrom;
}

function usable(points: readonly ValuePoint[]): ValuePoint[] {
  return points.filter((point) => Number.isFinite(point.value) && point.value > 0);
}

/** Which of the nine periods the primary series can show, and why not. */
export function periodAvailability(
  primary: PerformanceSeries | undefined,
  periods: readonly PeriodKey[] = PERIODS,
): PeriodAvailability[] {
  const points = primary ? usable(primary.points) : [];
  const first = points[0]?.date;
  const last = points[points.length - 1]?.date;
  const hasIntraday = (primary?.intraday?.length ?? 0) >= 2;
  return periods.map((period) => {
    if (period === "1D" && hasIntraday) return { period, available: true, reason: null };
    if (!first || !last || points.length < 2) {
      return { period, available: false, reason: "Not enough history yet." };
    }
    if (period === "ALL") return { period, available: true, reason: null };
    const lookback = lookbackDate(period, last);
    if (lookback !== null && first <= lookback) return { period, available: true, reason: null };
    return {
      period,
      available: false,
      reason: `Needs ${PERIOD_PHRASE[period]} of history; this record starts ${formatDate(first)}.`,
    };
  });
}

/** True when the `1D` window is drawn from intraday points (a time axis). */
export function isIntradayWindow(
  period: PeriodKey,
  primary: PerformanceSeries | undefined,
): boolean {
  return period === "1D" && (primary?.intraday?.length ?? 0) >= 2;
}

/**
 * Slices every series to the period window ending on the primary series' last date, computes the
 * change against each series' own window start, and assigns colours and dash patterns.
 */
export function buildWindow(
  series: readonly PerformanceSeries[],
  period: PeriodKey,
  mode: "level" | "percent",
  chartLiveFrom: ISODate | null | undefined,
): { intraday: boolean; series: WindowSeries[] } {
  const primary = series[0];
  const intraday = isIntradayWindow(period, primary);
  const primaryPoints = primary ? usable(primary.points) : [];
  const asOf = primaryPoints[primaryPoints.length - 1]?.date;

  const fixed: Record<string, ChartColor> = {};
  for (const item of series) if (item.color !== undefined) fixed[item.id] = item.color;
  const colors = assignChartColors(
    series.map((item) => item.id),
    fixed,
  );
  const useDashes = series.length >= 3;

  const result = series.map((item, index): WindowSeries => {
    const liveFrom = index === 0 && item.liveFrom === undefined ? chartLiveFrom : item.liveFrom;
    let raw: { t: number; date: ISODate; value: number }[] = [];
    if (intraday) {
      raw = (item.intraday ?? [])
        .map((point) => ({ t: timeMs(point.time), value: point.value }))
        .filter(
          (point) => Number.isFinite(point.t) && Number.isFinite(point.value) && point.value > 0,
        )
        .map((point) => ({ ...point, date: toISODate(new Date(point.t)) }));
    } else if (asOf) {
      raw = slicePeriod(usable(item.points), period, asOf).map((point) => ({
        t: dayMs(point.date),
        date: point.date,
        value: point.value,
      }));
    }
    const base = raw[0]?.value ?? 1;
    const dash = useDashes
      ? SERIES_DASHES[index % SERIES_DASHES.length]
      : item.dashed
        ? SERIES_DASHES[1]
        : "";
    return {
      id: item.id,
      label: item.label,
      color: colors.get(item.id) ?? "muted",
      dash: item.dashed && dash === "" ? SERIES_DASHES[1] : dash,
      liveFrom,
      points: raw.map((point) => {
        const change = point.value / base - 1;
        return {
          ...point,
          change,
          y: mode === "percent" ? change : point.value,
          backtest: isBacktest(point.date, liveFrom),
        };
      }),
    };
  });
  return { intraday, series: result };
}

/** Sorted, de-duplicated x positions (epoch ms) of the given series: what the crosshair snaps to. */
export function unionTimes(series: readonly WindowSeries[]): number[] {
  const set = new Set<number>();
  for (const item of series) for (const point of item.points) set.add(point.t);
  return [...set].sort((a, b) => a - b);
}

const byTime = bisector<WindowPoint, number>((point) => point.t);

/** The series' point on or before `t` (forward-filled across holidays); `null` before its start. */
export function pointAt(series: WindowSeries, t: number): WindowPoint | null {
  const index = byTime.right(series.points, t) - 1;
  return index >= 0 ? series.points[index] : null;
}

/** Index in `times` of the value closest to `t`. */
export function nearestIndex(times: readonly number[], t: number): number {
  if (times.length === 0) return -1;
  const right = bisector<number, number>((value) => value).left(times, t);
  if (right <= 0) return 0;
  if (right >= times.length) return times.length - 1;
  return t - times[right - 1] <= times[right] - t ? right - 1 : right;
}
