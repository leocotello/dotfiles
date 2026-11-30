/**
 * The index page's chart state (which lives in the URL) and the compact form its chart data
 * travels in. Pure and client-safe: the page, the server action and the chart panel share it.
 *
 * URL: `?period=5Y&return=price&benchmark=1`. Defaults are left out, so a plain `/i/<slug>` is
 * the canonical address.
 */

import { DEFAULT_PERIOD, PERIOD_KEYS } from "@/lib/domain/methodology";
import type { ISODate, PeriodKey, ReturnType, ValuePoint } from "@/lib/engine/types";
import type { IndexSeries } from "@/lib/indices/types";
import type { DataProvenance } from "@/lib/market/types";

/* ------------------------------------ url state --------------------------------- */

export interface ChartState {
  period: PeriodKey;
  returnType: ReturnType;
  /** Overlay the index's benchmark, both lines rebased to 0% at the window start. */
  benchmark: boolean;
}

export interface ChartDefaults {
  /** The index's own default series. */
  returnType: ReturnType;
  /** `false` when the index has no benchmark: the overlay is never on. */
  hasBenchmark: boolean;
}

export const CHART_PARAMS = { period: "period", returnType: "return", benchmark: "benchmark" };

type ParamValue = string | string[] | null | undefined;

function first(value: ParamValue): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/** Reads the chart state from search params; anything missing or invalid falls back to the default. */
export function parseChartState(
  read: (name: string) => ParamValue,
  defaults: ChartDefaults,
): ChartState {
  const period = first(read(CHART_PARAMS.period)).toUpperCase();
  const returnType = first(read(CHART_PARAMS.returnType)).toLowerCase();
  const benchmark = first(read(CHART_PARAMS.benchmark));
  return {
    period: PERIOD_KEYS.find((key) => key === period) ?? DEFAULT_PERIOD,
    returnType: returnType === "price" || returnType === "total" ? returnType : defaults.returnType,
    benchmark: defaults.hasBenchmark && (benchmark === "1" || benchmark === "true"),
  };
}

/**
 * The search string for a chart state (`""` or `"?…"`), keeping every unrelated parameter of
 * `current` and leaving defaults out.
 */
export function chartStateSearch(
  state: ChartState,
  defaults: ChartDefaults,
  current: string = "",
): string {
  const params = new URLSearchParams(current);
  for (const name of Object.values(CHART_PARAMS)) params.delete(name);
  if (state.period !== DEFAULT_PERIOD) params.set(CHART_PARAMS.period, state.period);
  if (state.returnType !== defaults.returnType) {
    params.set(CHART_PARAMS.returnType, state.returnType);
  }
  if (state.benchmark && defaults.hasBenchmark) params.set(CHART_PARAMS.benchmark, "1");
  const search = params.toString();
  return search ? `?${search}` : "";
}

/** One chart payload serves every period of a return type and benchmark choice. */
export function chartDataKey(state: Pick<ChartState, "returnType" | "benchmark">): string {
  return `${state.returnType}:${state.benchmark ? "benchmark" : "plain"}`;
}

/* ------------------------------------ payload ----------------------------------- */

export interface ChartBenchmarkPayload {
  id: string;
  name: string;
  shortName: string;
  /** "tracked via SPY (ETF proxy)". */
  note: string;
  /** Position of the benchmark's first value in the index's dates. */
  offset: number;
  /** Levels rebased to the index level on the first shared date. */
  values: number[];
}

/**
 * The whole history of one return type, compactly: dates as day offsets from `start`, values in
 * a parallel array. The chart slices periods out of it, so switching period needs no request.
 */
export interface ChartPayload {
  returnType: ReturnType;
  /** `null` = no track record. */
  start: ISODate | null;
  days: number[];
  values: number[];
  benchmark: ChartBenchmarkPayload | null;
  /** The latest session's path, starting at the previous close; `null` when there is none. */
  intraday: { time: string; value: number }[] | null;
  asOf: ISODate | null;
  provenance: DataProvenance;
}

const DAY_MS = 86_400_000;

function dayNumber(date: ISODate): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

/** Index levels are shown with two decimals; four keep every derived return exact enough. */
function compact(value: number): number {
  return Math.round(value * 1e4) / 1e4;
}

/**
 * Packs the full-history series (period `ALL`) and, when there is one, the intraday path of the
 * `1D` series into a payload.
 */
export function encodeChartPayload(
  all: Pick<IndexSeries, "returnType" | "points" | "benchmark" | "asOf" | "provenance">,
  intraday: IndexSeries["intraday"],
): ChartPayload {
  const { points } = all;
  const start = points[0]?.date ?? null;
  const base = start ? dayNumber(start) : 0;

  let benchmark: ChartBenchmarkPayload | null = null;
  if (all.benchmark && all.benchmark.points.length >= 2) {
    const offset = points.findIndex((point) => point.date === all.benchmark?.points[0].date);
    // The benchmark is aligned with the index dates from its first value on; anything else
    // cannot be expressed as an offset and is left out rather than drawn on the wrong dates.
    const aligned =
      offset >= 0 &&
      all.benchmark.points.length === points.length - offset &&
      all.benchmark.points[all.benchmark.points.length - 1].date === points[points.length - 1].date;
    if (aligned) {
      benchmark = {
        id: all.benchmark.id,
        name: all.benchmark.name,
        shortName: all.benchmark.shortName,
        note: all.benchmark.note,
        offset,
        values: all.benchmark.points.map((point) => compact(point.value)),
      };
    }
  }

  return {
    returnType: all.returnType,
    start,
    days: points.map((point) => dayNumber(point.date) - base),
    values: points.map((point) => compact(point.value)),
    benchmark,
    intraday:
      intraday && intraday.points.length >= 2
        ? intraday.points.map((point) => ({ time: point.time, value: compact(point.value) }))
        : null,
    asOf: all.asOf,
    provenance: all.provenance,
  };
}

export interface DecodedChart {
  points: ValuePoint[];
  benchmark: ValuePoint[] | null;
}

/** Unpacks a payload into the dated points the chart draws. */
export function decodeChartPayload(payload: ChartPayload): DecodedChart {
  if (!payload.start) return { points: [], benchmark: null };
  const base = dayNumber(payload.start);
  const dates = payload.days.map((day) =>
    new Date((base + day) * DAY_MS).toISOString().slice(0, 10),
  );
  const points = dates.map((date, position) => ({ date, value: payload.values[position] }));
  const benchmark = payload.benchmark
    ? payload.benchmark.values.map((value, position) => ({
        date: dates[position + (payload.benchmark?.offset ?? 0)],
        value,
      }))
    : null;
  return { points, benchmark };
}
