import { describe, expect, it } from "vitest";

import type { IndexSeries } from "@/lib/indices/types";

import {
  chartDataKey,
  chartStateSearch,
  decodeChartPayload,
  encodeChartPayload,
  parseChartState,
  type ChartDefaults,
} from "./chart-payload";

const DEFAULTS: ChartDefaults = { returnType: "total", hasBenchmark: true };

function reader(search: string) {
  const params = new URLSearchParams(search);
  return (name: string) => params.get(name);
}

describe("chart state in the URL", () => {
  it("falls back to the defaults for missing and invalid values", () => {
    expect(parseChartState(reader(""), DEFAULTS)).toEqual({
      period: "1Y",
      returnType: "total",
      benchmark: false,
    });
    expect(parseChartState(reader("period=2Y&return=gross&benchmark=yes"), DEFAULTS)).toEqual({
      period: "1Y",
      returnType: "total",
      benchmark: false,
    });
  });

  it("reads every parameter, case-insensitively, and the first of repeated values", () => {
    expect(parseChartState(reader("period=ytd&return=PRICE&benchmark=1"), DEFAULTS)).toEqual({
      period: "YTD",
      returnType: "price",
      benchmark: true,
    });
    const record: Record<string, string | string[] | undefined> = { period: ["5Y", "1D"] };
    expect(parseChartState((name) => record[name], DEFAULTS).period).toBe("5Y");
  });

  it("never turns the overlay on for an index without a benchmark", () => {
    const state = parseChartState(reader("benchmark=1"), { ...DEFAULTS, hasBenchmark: false });
    expect(state.benchmark).toBe(false);
  });

  it("writes only what differs from the defaults and keeps unrelated parameters", () => {
    expect(
      chartStateSearch({ period: "1Y", returnType: "total", benchmark: false }, DEFAULTS),
    ).toBe("");
    expect(
      chartStateSearch(
        { period: "5Y", returnType: "price", benchmark: true },
        DEFAULTS,
        "?ref=share&period=1D",
      ),
    ).toBe("?ref=share&period=5Y&return=price&benchmark=1");
    expect(
      chartStateSearch(
        { period: "1Y", returnType: "total", benchmark: false },
        { returnType: "price", hasBenchmark: true },
      ),
    ).toBe("?return=total");
  });

  it("round-trips through parse", () => {
    const state = { period: "6M", returnType: "price", benchmark: true } as const;
    const search = chartStateSearch(state, DEFAULTS);
    expect(parseChartState(reader(search), DEFAULTS)).toEqual(state);
  });

  it("keys data by return type and overlay, not by period", () => {
    expect(chartDataKey({ returnType: "total", benchmark: false })).toBe("total:plain");
    expect(chartDataKey({ returnType: "price", benchmark: true })).toBe("price:benchmark");
  });
});

const PROVENANCE = { source: "Test data", isDemo: true, asOf: "2026-01-07", delayMinutes: null };

function series(overrides: Partial<IndexSeries> = {}): IndexSeries {
  return {
    indexId: "idx",
    slug: "test",
    period: "ALL",
    returnType: "total",
    currency: "USD",
    hasTrackRecord: true,
    points: [
      { date: "2025-12-31", value: 1000, isBacktest: true },
      { date: "2026-01-02", value: 1010.123456, isBacktest: true },
      { date: "2026-01-05", value: 1005.5, isBacktest: false },
      { date: "2026-01-07", value: 1020.00004, isBacktest: false },
    ],
    asOf: "2026-01-07",
    periodReturn: 0.02,
    liveFrom: "2026-01-05",
    firstLiveDate: "2026-01-05",
    benchmark: null,
    intraday: null,
    provenance: PROVENANCE,
    ...overrides,
  };
}

const BENCHMARK = {
  id: "sp500",
  name: "S&P 500",
  shortName: "S&P 500",
  proxyTicker: "SPY",
  proxySymbol: "SPY.ARCX",
  note: "tracked via SPY (ETF proxy)",
  currency: "USD",
  periodReturn: 0.01,
};

describe("chart payload", () => {
  it("restores the dates exactly and the values to four decimals", () => {
    const payload = encodeChartPayload(series(), null);
    expect(payload.start).toBe("2025-12-31");
    expect(payload.days).toEqual([0, 2, 5, 7]);
    expect(decodeChartPayload(payload)).toEqual({
      points: [
        { date: "2025-12-31", value: 1000 },
        { date: "2026-01-02", value: 1010.1235 },
        { date: "2026-01-05", value: 1005.5 },
        { date: "2026-01-07", value: 1020 },
      ],
      benchmark: null,
    });
  });

  it("places a benchmark that starts later on the index's own dates", () => {
    const payload = encodeChartPayload(
      series({
        benchmark: {
          ...BENCHMARK,
          points: [
            { date: "2026-01-02", value: 1010.123456 },
            { date: "2026-01-05", value: 1012 },
            { date: "2026-01-07", value: 1015 },
          ],
        },
      }),
      null,
    );
    expect(payload.benchmark?.offset).toBe(1);
    expect(decodeChartPayload(payload).benchmark).toEqual([
      { date: "2026-01-02", value: 1010.1235 },
      { date: "2026-01-05", value: 1012 },
      { date: "2026-01-07", value: 1015 },
    ]);
  });

  it("drops a benchmark that is not aligned with the index dates", () => {
    const payload = encodeChartPayload(
      series({
        benchmark: {
          ...BENCHMARK,
          points: [
            { date: "2026-01-02", value: 1010 },
            { date: "2026-01-07", value: 1015 },
          ],
        },
      }),
      null,
    );
    expect(payload.benchmark).toBeNull();
  });

  it("keeps an intraday path of at least two points and nothing shorter", () => {
    const path = {
      date: "2026-01-07",
      previousClose: 1005.5,
      points: [
        { time: "2026-01-07T14:30:00.000Z", value: 1005.5 },
        { time: "2026-01-07T21:00:00.000Z", value: 1020.00004 },
      ],
    };
    expect(encodeChartPayload(series(), path).intraday).toEqual([
      { time: "2026-01-07T14:30:00.000Z", value: 1005.5 },
      { time: "2026-01-07T21:00:00.000Z", value: 1020 },
    ]);
    expect(
      encodeChartPayload(series(), { ...path, points: path.points.slice(0, 1) }).intraday,
    ).toBeNull();
  });

  it("is empty without a track record", () => {
    const payload = encodeChartPayload(
      series({ points: [], asOf: null, hasTrackRecord: false }),
      null,
    );
    expect(payload.start).toBeNull();
    expect(decodeChartPayload(payload)).toEqual({ points: [], benchmark: null });
  });
});
