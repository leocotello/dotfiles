import { scaleUtc } from "d3-scale";
import { describe, expect, it } from "vitest";

import { dateTicks } from "./axis";
import { assignChartColors, foldShares } from "./colors";
import { estimateTextWidth, formatShare, percentTickFormatter, roundSharesToTotal } from "./format";
import {
  buildWindow,
  nearestIndex,
  periodAvailability,
  pointAt,
  type PerformanceSeries,
} from "./performance-model";

const points = (from: string, values: number[]) =>
  values.map((value, i) => ({
    date: new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10),
    value,
  }));

describe("chart colours", () => {
  it("assigns in order, skipping fixed steps, and folds the tail into Other", () => {
    const colors = assignChartColors(["a", "b", "c"], { b: 1 });
    expect([colors.get("a"), colors.get("b"), colors.get("c")]).toEqual([2, 1, 3]);
    const shares = foldShares(
      Array.from({ length: 10 }, (_, i) => ({ key: `k${i}`, label: `K${i}`, value: 10 - i })),
      { max: 8 },
    );
    expect(shares).toHaveLength(8);
    expect(shares[7]).toMatchObject({ key: "other", color: "muted", value: 3 + 2 + 1 });
    expect(shares[7].members).toHaveLength(3);
  });
});

describe("performance model", () => {
  const series: PerformanceSeries = {
    id: "x",
    label: "X",
    points: points("2026-01-01", [100, 110, 99, 121]),
  };

  it("disables periods longer than the history, with a reason", () => {
    const options = periodAvailability(series);
    expect(options.find((o) => o.period === "ALL")?.available).toBe(true);
    const year = options.find((o) => o.period === "1Y");
    expect(year?.available).toBe(false);
    expect(year?.reason).toContain("Jan 1, 2026");
  });

  it("rebases to the window start and flags backtest points", () => {
    const view = buildWindow([series], "ALL", "percent", "2026-01-03");
    const [first, , third, fourth] = view.series[0].points;
    expect(first.y).toBe(0);
    expect(fourth.change).toBeCloseTo(0.21);
    expect(first.backtest).toBe(true);
    expect(third.backtest).toBe(false);
  });

  it("finds the nearest time and forward-fills lookups", () => {
    expect(nearestIndex([0, 10, 20], 14)).toBe(1);
    expect(nearestIndex([0, 10, 20], 16)).toBe(2);
    const view = buildWindow([series], "ALL", "level", undefined);
    const day2 = Date.parse("2026-01-02T12:00:00Z");
    expect(pointAt(view.series[0], day2)?.value).toBe(110);
    expect(pointAt(view.series[0], 0)).toBeNull();
  });
});

describe("axes", () => {
  it("never repeats, overlaps or clips date labels on a narrow plot", () => {
    const scale = scaleUtc()
      .domain([Date.parse("2021-11-29"), Date.parse("2026-11-27")])
      .range([0, 260]);
    const ticks = dateTicks(scale, 260, "year", "UTC");
    const labels = ticks.map((tick) => tick.label);
    expect(new Set(labels).size).toBe(labels.length);
    ticks.forEach((tick, i) => {
      const half = estimateTextWidth(tick.label) / 2;
      expect(tick.position - half).toBeGreaterThanOrEqual(0);
      expect(tick.position + half).toBeLessThanOrEqual(260);
      if (i > 0) expect(tick.position - half).toBeGreaterThan(ticks[i - 1].position);
    });
  });

  it("formats percent ticks with a sign and a clean zero", () => {
    const format = percentTickFormatter([-0.1, 0, 0.1]);
    expect([format(-0.1), format(0), format(0.1)]).toEqual(["−10%", "0%", "+10%"]);
  });
});

describe("roundSharesToTotal", () => {
  const sum = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) * 1000);

  it("makes three equal thirds add up to 100.0%", () => {
    const rounded = roundSharesToTotal([1 / 3, 1 / 3, 1 / 3]);
    expect(rounded.map((value) => formatShare(value, 1))).toEqual(["33.4%", "33.3%", "33.3%"]);
    expect(sum(rounded)).toBe(1000);
  });

  it("gives the missing tenth to the largest remainder", () => {
    // 81.04 / 10.53 / 8.43 rounds to 81.0 + 10.5 + 8.4 = 99.9 on its own.
    const rounded = roundSharesToTotal([0.8104, 0.1053, 0.0843]);
    expect(rounded.map((value) => formatShare(value, 1))).toEqual(["81.1%", "10.5%", "8.4%"]);
    expect(sum(rounded)).toBe(1000);
  });

  it("keeps shares that are already exact and follows a total below 100%", () => {
    expect(roundSharesToTotal([0.25, 0.25, 0.5])).toEqual([0.25, 0.25, 0.5]);
    expect(sum(roundSharesToTotal([0.3333, 0.3333]))).toBe(667);
    expect(roundSharesToTotal([])).toEqual([]);
  });
});
