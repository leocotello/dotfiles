import { describe, expect, it } from "vitest";

import { addDays } from "./dates";
import {
  beta,
  computePerformanceStats,
  correlation,
  downsample,
  drawdownSeries,
  isBacktestDate,
  periodReturn,
  rebase,
  rebaseValues,
  slicePeriod,
  toValueSeries,
} from "./stats";
import { seededRandom, weekdays } from "./test-helpers";
import type { IndexPoint, ISODate, PeriodKey, ValuePoint } from "./types";

const MS_PER_DAY = 86_400_000;
const utc = (date: ISODate) =>
  Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10));

/** Points with the same level for PR and TR. */
function series(dates: readonly ISODate[], levels: readonly number[]): IndexPoint[] {
  return dates.map((date, index) => ({ date, pr: levels[index], tr: levels[index] }));
}

/**
 * One point per calendar day from `from` to `to` whose level encodes its date: 1000 + days since
 * `from`. The anchor a period return used can therefore be read straight off the result.
 */
function daily(from: ISODate, to: ISODate): IndexPoint[] {
  const points: IndexPoint[] = [];
  for (let date = from, level = 1000; date <= to; date = addDays(date, 1), level += 1) {
    points.push({ date, pr: level, tr: level });
  }
  return points;
}

/** The return `daily()` must report when the anchor of the period is `anchor`. */
function expectedReturn(from: ISODate, anchor: ISODate, asOf: ISODate): number {
  const level = (date: ISODate) => 1000 + (utc(date) - utc(from)) / MS_PER_DAY;
  return level(asOf) / level(anchor) - 1;
}

describe("periodReturn", () => {
  const from = "2019-01-01";

  it("looks back to the exact calendar boundary", () => {
    const asOf = "2024-03-31";
    const points = daily(from, asOf);
    const anchors: Record<Exclude<PeriodKey, "ALL">, ISODate> = {
      "1D": "2024-03-30",
      "1W": "2024-03-24",
      "1M": "2024-02-29", // 31 March − 1 month clamps to the leap day
      "3M": "2023-12-31",
      "6M": "2023-09-30", // clamps: September has 30 days
      YTD: "2023-12-31",
      "1Y": "2023-03-31",
      "5Y": "2019-03-31",
    };
    for (const [period, anchor] of Object.entries(anchors)) {
      expect(periodReturn(points, period as PeriodKey, "total"), period).toBeCloseTo(
        expectedReturn(from, anchor, asOf),
        12,
      );
    }
    expect(periodReturn(points, "ALL", "total")).toBeCloseTo(expectedReturn(from, from, asOf), 12);
  });

  it("handles leap days", () => {
    // From 29 Feb 2024, one year back is 28 Feb 2023 (there is no 29th).
    expect(periodReturn(daily(from, "2024-02-29"), "1Y", "price")).toBeCloseTo(
      expectedReturn(from, "2023-02-28", "2024-02-29"),
      12,
    );
    // From 28 Feb 2025, one year back is 28 Feb 2024 — not the leap day.
    expect(periodReturn(daily(from, "2025-02-28"), "1Y", "price")).toBeCloseTo(
      expectedReturn(from, "2024-02-28", "2025-02-28"),
      12,
    );
    // From 29 Feb 2024, five years back is 28 Feb 2019.
    expect(periodReturn(daily(from, "2024-02-29"), "5Y", "price")).toBeCloseTo(
      expectedReturn(from, "2019-02-28", "2024-02-29"),
      12,
    );
  });

  it("uses the last value on or before the look-back date when that date did not trade", () => {
    // Trading days around New Year 2024 (01-01 is a holiday, 12-30/31 a weekend).
    const points = series(
      ["2023-12-27", "2023-12-28", "2023-12-29", "2024-01-02"],
      [100, 101, 104, 106.08],
    );
    // YTD on 2 January: against the last close of the previous year, 29 December.
    expect(periodReturn(points, "YTD", "total")).toBeCloseTo(106.08 / 104 - 1, 12);
    // 1D on a Tuesday after a long weekend: against Friday.
    expect(periodReturn(points, "1D", "total")).toBeCloseTo(0.02, 12);
    // 1W: 26 December did not trade and nothing earlier exists → no anchor.
    expect(periodReturn(points, "1W", "total")).toBeNull();
  });

  it("returns null when the history is shorter than the period", () => {
    const points = daily("2024-01-15", "2024-03-31");
    expect(periodReturn(points, "1M", "total")).not.toBeNull();
    expect(periodReturn(points, "3M", "total")).toBeNull();
    expect(periodReturn(points, "6M", "total")).toBeNull();
    expect(periodReturn(points, "YTD", "total")).toBeNull();
    expect(periodReturn(points, "1Y", "total")).toBeNull();
    expect(periodReturn(points, "5Y", "total")).toBeNull();
    expect(periodReturn(points, "ALL", "total")).toBeCloseTo(1076 / 1000 - 1, 12);
  });

  it("includes a history that starts exactly on the look-back date, and no later", () => {
    expect(periodReturn(daily("2023-03-31", "2024-03-31"), "1Y", "total")).toBeCloseTo(0.366, 12);
    expect(periodReturn(daily("2023-04-01", "2024-03-31"), "1Y", "total")).toBeNull();
  });

  it("needs two points and never divides by an unusable level", () => {
    expect(periodReturn([], "ALL", "total")).toBeNull();
    expect(periodReturn(series(["2024-01-02"], [1000]), "ALL", "total")).toBeNull();
    expect(periodReturn(series(["2024-01-02"], [1000]), "1D", "total")).toBeNull();
    expect(periodReturn(series(["2024-01-02", "2024-01-03"], [0, 5]), "ALL", "total")).toBeNull();
  });

  it("reads the requested series and honours asOf", () => {
    const points: IndexPoint[] = [
      { date: "2024-01-02", pr: 1000, tr: 1000 },
      { date: "2024-01-03", pr: 1010, tr: 1020 },
      { date: "2024-01-04", pr: 1000, tr: 1071 },
    ];
    expect(periodReturn(points, "ALL", "price")).toBe(0);
    expect(periodReturn(points, "ALL", "total")).toBeCloseTo(0.071, 12);
    expect(periodReturn(points, "1D", "total")).toBeCloseTo(0.05, 12);
    expect(periodReturn(points, "1D", "total", "2024-01-03")).toBeCloseTo(0.02, 12);
    expect(periodReturn(points, "1D", "total", "2023-12-31")).toBeNull();
  });
});

describe("slicePeriod", () => {
  const points = daily("2023-01-01", "2024-03-31");

  it("starts at the anchor so the first drawn change is right", () => {
    const month = slicePeriod(points, "1M");
    expect(month[0].date).toBe("2024-02-29");
    expect(month[month.length - 1].date).toBe("2024-03-31");
    expect(month).toHaveLength(32);
    // First-to-last change of the slice is the period return.
    expect(month[month.length - 1].tr / month[0].tr - 1).toBeCloseTo(
      periodReturn(points, "1M", "total") as number,
      15,
    );
    expect(slicePeriod(points, "1D").map((point) => point.date)).toEqual([
      "2024-03-30",
      "2024-03-31",
    ]);
    expect(slicePeriod(points, "YTD")[0].date).toBe("2023-12-31");
  });

  it("returns the whole history when it is shorter than the period", () => {
    expect(slicePeriod(points, "5Y")).toHaveLength(points.length);
    expect(slicePeriod(points, "ALL")).toHaveLength(points.length);
  });

  it("ends at the last point on or before asOf", () => {
    const week = slicePeriod(points, "1W", "2023-06-15");
    expect(week.map((point) => point.date)).toEqual([
      "2023-06-08",
      "2023-06-09",
      "2023-06-10",
      "2023-06-11",
      "2023-06-12",
      "2023-06-13",
      "2023-06-14",
      "2023-06-15",
    ]);
    expect(slicePeriod(points, "1M", "2022-12-31")).toEqual([]);
    expect(slicePeriod([], "1M")).toEqual([]);
  });

  it("works on any dated series and does not alias the input", () => {
    const values: ValuePoint[] = [
      { date: "2024-01-02", value: 1 },
      { date: "2024-01-03", value: 2 },
    ];
    const all = slicePeriod(values, "ALL");
    expect(all).toEqual(values);
    expect(all).not.toBe(values);
  });
});

describe("computePerformanceStats", () => {
  it("measures drawdown, best and worst day on a known path", () => {
    // 100 → 120 → 90 → 108 → 60 → 130: the peak of 120 is followed by a low of 60 → −50%.
    const dates = weekdays("2024-01-01", "2024-01-08");
    const points = series(dates, [100, 120, 90, 108, 60, 130]);
    const stats = computePerformanceStats(points, { returnType: "total" });

    expect(stats.asOf).toBe("2024-01-08");
    expect(stats.value).toBe(130);
    expect(stats.maxDrawdown).toBeCloseTo(-0.5, 12);
    expect(stats.bestDay).toEqual({ date: "2024-01-08", ret: 130 / 60 - 1 });
    expect(stats.worstDay).toEqual({ date: "2024-01-05", ret: 60 / 108 - 1 });
    expect(stats.returns.ALL).toBeCloseTo(0.3, 12);
    expect(stats.returns["1D"]).toBeCloseTo(130 / 60 - 1, 12);
    expect(stats.returns["1W"]).toBeCloseTo(0.3, 12);
    expect(stats.returns["1M"]).toBeNull();
    // A week of history: no annualised figures.
    expect(stats.annualizedReturn).toBeNull();
    expect(stats.annualizedVolatility).toBeNull();
    expect(stats.liveReturn).toBeNull();

    expect(drawdownSeries(points, "total").map((point) => point.drawdown)).toEqual([
      0,
      0,
      90 / 120 - 1,
      108 / 120 - 1,
      60 / 120 - 1,
      0,
    ]);
  });

  it("reports a drawdown of exactly 0 for a series that never falls", () => {
    const stats = computePerformanceStats(
      series(weekdays("2024-01-01", "2024-01-05"), [100, 100, 101, 105, 105]),
      { returnType: "price" },
    );
    expect(stats.maxDrawdown).toBe(0);
    expect(Object.is(stats.maxDrawdown, -0)).toBe(false);
    expect(stats.worstDay).toEqual({ date: "2024-01-02", ret: 0 });
  });

  it("volatility of a constant series is 0", () => {
    const dates = weekdays("2024-01-01", "2024-03-29");
    const stats = computePerformanceStats(
      series(
        dates,
        dates.map(() => 1000),
      ),
      { returnType: "total" },
    );
    expect(stats.annualizedVolatility).toBe(0);
    expect(stats.maxDrawdown).toBe(0);
    expect(stats.returns.ALL).toBe(0);
  });

  it("annualises the standard deviation of daily log returns with √252", () => {
    // 20 log returns alternating +a, −a: mean 0, sample variance = 20a² / 19.
    const a = 0.01;
    const dates = weekdays("2024-01-01", "2024-01-29");
    expect(dates).toHaveLength(21);
    const levels = dates.map((_, index) => 1000 * Math.exp(index % 2 === 1 ? a : 0));
    const stats = computePerformanceStats(series(dates, levels), { returnType: "total" });

    expect(stats.annualizedVolatility).toBeCloseTo(a * Math.sqrt(20 / 19) * Math.sqrt(252), 12);
  });

  it("needs at least 20 daily returns for volatility", () => {
    const dates = weekdays("2024-01-01", "2024-01-26");
    expect(dates).toHaveLength(20);
    const levels = dates.map((_, index) => 1000 + index);
    expect(
      computePerformanceStats(series(dates, levels), { returnType: "total" }).annualizedVolatility,
    ).toBeNull();
  });

  it("annualises the return only with at least one year of history", () => {
    // Exactly two years, ×4 → 100% a year.
    const twoYears = series(["2022-01-03", "2023-06-30", "2024-01-03"], [1000, 2500, 4000]);
    expect(computePerformanceStats(twoYears, { returnType: "total" }).annualizedReturn).toBeCloseTo(
      1,
      12,
    );

    // Exactly one year: the annualised return is the return itself.
    const oneYear = series(["2023-03-31", "2024-03-31"], [1000, 1100]);
    const stats = computePerformanceStats(oneYear, { returnType: "total" });
    expect(stats.annualizedReturn).toBeCloseTo(0.1, 12);
    expect(stats.returns["1Y"]).toBeCloseTo(0.1, 12);

    // One day short of a year: not annualised.
    const short = series(["2023-04-01", "2024-03-31"], [1000, 1100]);
    expect(computePerformanceStats(short, { returnType: "total" }).annualizedReturn).toBeNull();

    // 18 months, +50%: 1.5^(1 / 1.5) − 1. (2022-01-01 → 2023-07-01 is 1 year + 181/365.)
    const eighteenMonths = series(["2022-01-01", "2023-07-01"], [1000, 1500]);
    expect(
      computePerformanceStats(eighteenMonths, { returnType: "total" }).annualizedReturn,
    ).toBeCloseTo(1.5 ** (1 / (1 + 181 / 365)) - 1, 12);
  });

  it("measures the live return from the close of the publish day", () => {
    const dates = ["2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05", "2024-01-08"];
    const points = series(dates, [1000, 1100, 1210, 1331, 1464.1]);
    const live = (liveFrom: ISODate | null | undefined) =>
      computePerformanceStats(points, { returnType: "total", liveFrom }).liveReturn;

    // Published on 01-04 (a trading day): the 01-04 close is the starting level.
    expect(live("2024-01-04")).toBeCloseTo(1464.1 / 1210 - 1, 12);
    // Published on Saturday 01-06: Friday's close is the starting level.
    expect(live("2024-01-06")).toBeCloseTo(1464.1 / 1331 - 1, 12);
    // Published before the series starts: everything is live.
    expect(live("2023-12-01")).toBeCloseTo(0.4641, 12);
    // Published on or after the last point: no live history yet.
    expect(live("2024-01-08")).toBeNull();
    expect(live("2024-02-01")).toBeNull();
    expect(live(null)).toBeNull();
    expect(live(undefined)).toBeNull();
  });

  it("reads the requested series", () => {
    const points: IndexPoint[] = [
      { date: "2024-01-02", pr: 1000, tr: 1000 },
      { date: "2024-01-03", pr: 990, tr: 1010 },
    ];
    expect(computePerformanceStats(points, { returnType: "price" }).value).toBe(990);
    expect(computePerformanceStats(points, { returnType: "total" }).value).toBe(1010);
    expect(computePerformanceStats(points, { returnType: "price" }).returns["1D"]).toBeCloseTo(
      -0.01,
      12,
    );
  });

  it("handles a single point and rejects an empty series", () => {
    const stats = computePerformanceStats(series(["2024-01-02"], [1000]), {
      returnType: "total",
      liveFrom: "2024-01-01",
    });
    expect(stats).toEqual({
      asOf: "2024-01-02",
      value: 1000,
      returns: {
        "1D": null,
        "1W": null,
        "1M": null,
        "3M": null,
        "6M": null,
        YTD: null,
        "1Y": null,
        "5Y": null,
        ALL: null,
      },
      annualizedReturn: null,
      annualizedVolatility: null,
      maxDrawdown: null,
      bestDay: null,
      worstDay: null,
      liveReturn: null,
    });
    expect(() => computePerformanceStats([], { returnType: "total" })).toThrow(RangeError);
  });

  it("never returns NaN or Infinity", () => {
    const random = seededRandom(5);
    const dates = weekdays("2019-06-03", "2024-12-31");
    const levels = dates.map(() => 500 + random() * 1000);
    const stats = computePerformanceStats(series(dates, levels), {
      returnType: "total",
      liveFrom: "2023-01-01",
    });
    const numbers = [
      stats.value,
      ...Object.values(stats.returns),
      stats.annualizedReturn,
      stats.annualizedVolatility,
      stats.maxDrawdown,
      stats.bestDay?.ret,
      stats.worstDay?.ret,
      stats.liveReturn,
    ];
    for (const value of numbers) expect(Number.isFinite(value)).toBe(true);
    expect(stats.maxDrawdown as number).toBeLessThan(0);
    expect(stats.maxDrawdown as number).toBeGreaterThan(-1);
  });
});

describe("isBacktestDate", () => {
  it("splits the track record at the live inception", () => {
    expect(isBacktestDate("2024-01-03", "2024-01-04")).toBe(true);
    expect(isBacktestDate("2024-01-04", "2024-01-04")).toBe(false);
    expect(isBacktestDate("2024-01-05", "2024-01-04")).toBe(false);
    expect(isBacktestDate("2024-01-05", null)).toBe(true);
    expect(isBacktestDate("2024-01-05", undefined)).toBe(true);
  });
});

describe("rebase", () => {
  it("rebases both series to 100 and keeps every ratio", () => {
    const points: IndexPoint[] = [
      { date: "2024-01-02", pr: 2000, tr: 2500 },
      { date: "2024-01-03", pr: 2100, tr: 2750 },
      { date: "2024-01-04", pr: 1900, tr: 2400 },
    ];
    expect(rebase(points)).toEqual([
      { date: "2024-01-02", pr: 100, tr: 100 },
      { date: "2024-01-03", pr: 105, tr: 110 },
      { date: "2024-01-04", pr: 95, tr: 96 },
    ]);
    expect(rebase(points, 1)[1]).toEqual({ date: "2024-01-03", pr: 1.05, tr: 1.1 });
    expect(rebase([])).toEqual([]);
    expect(rebaseValues([50, 75, 25])).toEqual([100, 150, 50]);
    expect(rebaseValues([])).toEqual([]);
  });

  it("converts an index into a plain value series", () => {
    const points: IndexPoint[] = [{ date: "2024-01-02", pr: 1, tr: 2 }];
    expect(toValueSeries(points, "price")).toEqual([{ date: "2024-01-02", value: 1 }]);
    expect(toValueSeries(points, "total")).toEqual([{ date: "2024-01-02", value: 2 }]);
  });
});

describe("correlation and beta", () => {
  const dates = weekdays("2024-01-01", "2024-03-29");
  const random = seededRandom(9);
  const returns = dates.map(() => (random() - 0.5) * 0.04);
  const path = (transform: (ret: number) => number): ValuePoint[] => {
    let value = 100;
    return dates.map((date, index) => {
      if (index > 0) value *= 1 + transform(returns[index]);
      return { date, value };
    });
  };
  const benchmark = path((ret) => ret);

  it("is 1 against itself and −1 against its mirror image", () => {
    expect(correlation(benchmark, benchmark)).toBeCloseTo(1, 12);
    expect(
      correlation(
        path((ret) => -ret),
        benchmark,
      ),
    ).toBeCloseTo(-1, 12);
    expect(beta(benchmark, benchmark)).toBeCloseTo(1, 12);
  });

  it("beta scales with the size of the moves", () => {
    const doubled = path((ret) => 2 * ret);
    expect(beta(doubled, benchmark)).toBeCloseTo(2, 12);
    expect(beta(benchmark, doubled)).toBeCloseTo(0.5, 12);
    expect(correlation(doubled, benchmark)).toBeCloseTo(1, 12);
    // A constant offset in returns changes neither.
    expect(
      beta(
        path((ret) => 2 * ret + 0.001),
        benchmark,
      ),
    ).toBeCloseTo(2, 10);
  });

  it("uses only dates present in both series", () => {
    // Drop every fifth date from one side: returns are then measured between common dates on
    // both sides, so a perfectly dependent pair is still perfectly correlated.
    const sparse = benchmark.filter((_, index) => index % 5 !== 2);
    const scaled = benchmark.map((point) => ({ date: point.date, value: point.value * 3 }));
    expect(correlation(sparse, scaled)).toBeCloseTo(1, 12);
    expect(beta(sparse, scaled)).toBeCloseTo(1, 12);
  });

  it("returns null without enough overlap or without movement", () => {
    expect(correlation(benchmark.slice(0, 20), benchmark)).toBeNull();
    expect(correlation(benchmark.slice(0, 21), benchmark)).not.toBeNull();
    expect(beta(benchmark.slice(0, 20), benchmark)).toBeNull();
    const shifted = benchmark.map((point) => ({
      date: addDays(point.date, 2000),
      value: point.value,
    }));
    expect(correlation(benchmark, shifted)).toBeNull();
    const flat = benchmark.map((point) => ({ date: point.date, value: 100 }));
    expect(correlation(benchmark, flat)).toBeNull();
    expect(beta(benchmark, flat)).toBeNull();
    expect(beta(flat, benchmark)).toBe(0);
  });
});

describe("downsample", () => {
  it("returns exactly n values and keeps the first and the last", () => {
    const random = seededRandom(1);
    const values = Array.from({ length: 1000 }, () => random() * 100);
    for (const n of [3, 4, 40, 999]) {
      const sampled = downsample(values, n);
      expect(sampled).toHaveLength(n);
      expect(sampled[0]).toBe(values[0]);
      expect(sampled[n - 1]).toBe(values[999]);
      // Every sampled value is an original value, in the original order.
      let cursor = 0;
      for (const value of sampled) {
        cursor = values.indexOf(value, cursor);
        expect(cursor).toBeGreaterThanOrEqual(0);
        cursor += 1;
      }
    }
  });

  it("keeps the shape: a spike survives", () => {
    const values = Array.from({ length: 500 }, (_, index) => (index === 250 ? 1000 : 10));
    const sampled = downsample(values, 40);
    expect(Math.max(...sampled)).toBe(1000);
  });

  it("returns a copy when there is nothing to reduce", () => {
    const values = [1, 2, 3];
    expect(downsample(values, 3)).toEqual(values);
    expect(downsample(values, 40)).toEqual(values);
    expect(downsample(values, 40)).not.toBe(values);
  });

  it("handles degenerate sizes and drops non-finite values", () => {
    expect(downsample([1, 2, 3, 4], 0)).toEqual([]);
    expect(downsample([1, 2, 3, 4], -1)).toEqual([]);
    expect(downsample([1, 2, 3, 4], Number.NaN)).toEqual([]);
    expect(downsample([1, 2, 3, 4], 1)).toEqual([4]);
    expect(downsample([1, 2, 3, 4], 2)).toEqual([1, 4]);
    expect(downsample([], 10)).toEqual([]);
    expect(downsample([1, Number.NaN, 3, Number.POSITIVE_INFINITY], 10)).toEqual([1, 3]);
  });
});
