import { describe, expect, it } from "vitest";

import { computeContributions } from "./contributions";
import { computeIndexSeries } from "./series";
import { periodReturn } from "./stats";
import {
  bars,
  constituent,
  fxSeries,
  indexSpec,
  randomWalk,
  seededRandom,
  weekdays,
} from "./test-helpers";
import type { CompositionSegment, ContributionRow, PeriodKey } from "./types";

const byId = (rows: ContributionRow[]) => new Map(rows.map((row) => [row.id, row]));
const total = (rows: ContributionRow[]) =>
  rows.reduce((sum, row) => sum + (row.contribution ?? 0), 0);

function equalSegment(
  ids: string[],
  rebalance: CompositionSegment["rebalance"],
  effectiveFrom = "2000-01-01",
): CompositionSegment {
  return { effectiveFrom, method: "equal", rebalance, members: ids.map((id) => ({ id })) };
}

describe("computeContributions: worked example", () => {
  // The quarterly example of series.test.ts. 03-28 is the last trading day of Q1.
  //   P: 100, 150, 165, 165        Q: 100, 90, 90, 108
  // 03-27: 5 units each, V = 1000.
  // 03-28: P earns 5 × 50 = +250, Q earns 5 × −10 = −50 → V = 1200.
  //        Rebalance at the close: P 4 units, Q 6.666… units.
  // 04-01: P earns 4 × 15 = +60, Q 0 → V = 1260.
  // 04-02: P 0, Q earns 6.666… × 18 = +120 → V = 1380.
  // Cumulative points: P 0, 250, 310, 310 — Q 0, −50, −50, 70 — sum 0, 200, 260, 380 = V − 1000.
  const days = ["2024-03-27", "2024-03-28", "2024-04-01", "2024-04-02"];
  const result = computeIndexSeries(
    indexSpec("2024-03-27", [equalSegment(["P", "Q"], "quarterly")]),
    [
      constituent("P", bars(days, [100, 150, 165, 165])),
      constituent("Q", bars(days, [100, 90, 90, 108])),
    ],
    { includeContributions: true },
  );

  it("records cumulative contributions in index points", () => {
    const { cumulative } = result.contributions!;
    [0, 250, 310, 310].forEach((value, index) => expect(cumulative.P[index]).toBeCloseTo(value, 9));
    [0, -50, -50, 70].forEach((value, index) => expect(cumulative.Q[index]).toBeCloseTo(value, 9));
  });

  it("attributes the whole history", () => {
    const rows = computeContributions(result, "ALL");

    expect(rows.map((row) => row.id)).toEqual(["P", "Q"]);
    const { P, Q } = Object.fromEntries(byId(rows)) as Record<string, ContributionRow>;
    // P: 310 points on a base of 1000 = +31%; its own return 165 / 100 − 1 = +65%.
    expect(P.contribution).toBeCloseTo(0.31, 12);
    expect(P.periodReturn).toBeCloseTo(0.65, 12);
    // Q: 70 points = +7%; its own return 108 / 100 − 1 = +8%.
    expect(Q.contribution).toBeCloseTo(0.07, 12);
    expect(Q.periodReturn).toBeCloseTo(0.08, 12);
    // Together: +38% = 1380 / 1000 − 1.
    expect(total(rows)).toBeCloseTo(0.38, 12);

    // Opening weights of the three days: 0.5, 0.5 (after the rebalance), then drifted.
    expect(P.weight).toBe(0.5);
    expect(P.averageWeight).toBeCloseTo((0.5 + 0.5 + 660 / 1260) / 3, 12);
    expect(P.endWeight).toBeCloseTo(660 / 1380, 12);
    expect(Q.averageWeight).toBeCloseTo((0.5 + 0.5 + 600 / 1260) / 3, 12);
    expect(P.averageWeight + Q.averageWeight).toBeCloseTo(1, 12);
  });

  it("attributes an explicit range: weight × return when nothing is traded in between", () => {
    // From the 03-28 close (50 / 50, V = 1200) to 04-02:
    //   P: 165 / 150 − 1 = +10% → 0.5 × 10% = 5%      Q: 108 / 90 − 1 = +20% → 0.5 × 20% = 10%
    //   index: 1380 / 1200 − 1 = 15%
    const rows = computeContributions(result, { from: "2024-03-28" });
    const { P, Q } = Object.fromEntries(byId(rows)) as Record<string, ContributionRow>;

    expect(rows.map((row) => row.id)).toEqual(["Q", "P"]);
    expect(P.periodReturn).toBeCloseTo(0.1, 12);
    expect(P.contribution).toBeCloseTo(0.05, 12);
    expect(Q.periodReturn).toBeCloseTo(0.2, 12);
    expect(Q.contribution).toBeCloseTo(0.1, 12);
    expect(total(rows)).toBeCloseTo(0.15, 12);

    // A range that ends early; bounds resolve to the last index date on or before them.
    const early = computeContributions(result, { from: "2024-03-01", to: "2024-03-31" });
    expect(total(early)).toBeCloseTo(0.2, 12);
    expect(byId(early).get("Q")!.contribution).toBeCloseTo(-0.05, 12);
  });

  it("uses the same anchor as periodReturn for period keys", () => {
    // 1D on 04-02: against 04-01 (V = 1260). Q earned 120 points, P nothing.
    const day = computeContributions(result, "1D");
    expect(byId(day).get("Q")!.contribution).toBeCloseTo(120 / 1260, 12);
    expect(byId(day).get("P")!.contribution).toBe(0);
    expect(total(day)).toBeCloseTo(periodReturn(result.points, "1D", "total") as number, 12);
    // 1W reaches back to 03-26, before the series: no anchor, like periodReturn.
    expect(periodReturn(result.points, "1W", "total")).toBeNull();
    expect(computeContributions(result, "1W")).toEqual([]);
  });

  it("returns nothing without contribution data or without a period", () => {
    expect(computeContributions({ points: result.points })).toEqual([]);
    expect(computeContributions(result, { from: "2024-04-02" })).toEqual([]);
    expect(computeContributions(result, { to: "2024-03-01" })).toEqual([]);
    expect(
      computeContributions({
        points: result.points.slice(0, 1),
        contributions: result.contributions,
      }),
    ).toEqual([]);
  });
});

describe("computeContributions: joiners and leavers", () => {
  it("measures a late entrant from the day it joined", () => {
    // The late-entrant example of series.test.ts: L joins at the 03-28 rebalance with
    // 350 / 55 = 6.3636… units and earns 6.3636… × (66 − 55) = 70 points by 04-02.
    const days = ["2024-03-26", "2024-03-27", "2024-03-28", "2024-04-01", "2024-04-02"];
    const result = computeIndexSeries(
      indexSpec("2024-03-26", [equalSegment(["A", "B", "L"], "quarterly")]),
      [
        constituent("A", bars(days, [100, 110, 110, 121, 121])),
        constituent("B", bars(days, [100, 100, 100, 100, 110])),
        constituent("L", bars(days, [null, 50, 55, 55, 66])),
      ],
      { includeContributions: true },
    );
    const rows = computeContributions(result, "ALL");
    const late = byId(rows).get("L")!;

    expect(late.weight).toBe(0);
    expect(late.contribution).toBeCloseTo(0.07, 12);
    expect(late.periodReturn).toBeCloseTo(66 / 55 - 1, 12);
    // Held on 2 of the 4 days, at 1/3 and 350 / 1085.
    expect(late.averageWeight).toBeCloseTo((1 / 3 + 350 / 1085) / 4, 12);
    expect(total(rows)).toBeCloseTo(0.19, 12);
  });

  it("lists a leaver for periods it was held in, and a same-day joiner with no return yet", () => {
    // The reconstitution example: S leaves and N joins at the 01-04 close.
    const days = ["2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05"];
    const result = computeIndexSeries(
      indexSpec("2024-01-02", [
        equalSegment(["R", "S"], "none", "2024-01-02"),
        equalSegment(["R", "N"], "none", "2024-01-04"),
      ]),
      [
        constituent("R", bars(days, [100, 110, 120, 132])),
        constituent("S", bars(days, [50, 55, 60, 30])),
        constituent("N", bars(days, [10, 10, 10, 11])),
      ],
      { includeContributions: true },
    );

    const untilSwap = byId(computeContributions(result, { to: "2024-01-04" }));
    expect(untilSwap.get("S")).toMatchObject({ weight: 0.5, endWeight: 0 });
    expect(untilSwap.get("S")!.contribution).toBeCloseTo(0.1, 12);
    expect(untilSwap.get("S")!.periodReturn).toBeCloseTo(0.2, 12);
    expect(untilSwap.get("N")).toEqual({
      id: "N",
      weight: 0,
      averageWeight: 0,
      endWeight: 0.5,
      periodReturn: null,
      contribution: 0,
    });

    // After the swap S is gone: only R and N are listed, 5% each (0.5 × 10%).
    const afterSwap = computeContributions(result, { from: "2024-01-04" });
    expect(afterSwap.map((row) => row.id)).toEqual(["N", "R"]);
    expect(afterSwap[0].contribution).toBeCloseTo(0.05, 12);
    expect(afterSwap[1].contribution).toBeCloseTo(0.05, 12);
  });
});

describe("computeContributions: properties", () => {
  const calendar = weekdays("2021-01-04", "2024-06-28");
  const random = seededRandom(123);
  const closes = (start: number) => randomWalk(random, calendar.length, start);
  const withYield = (prices: number[], daily: number) =>
    prices.map((price, index) => price * (1 - daily) ** (calendar.length - 1 - index));
  const a = closes(80);
  const b = closes(300);
  const c = closes(1500);
  const d = closes(20).map((price, index) => (calendar[index] < "2022-03-10" ? null : price));
  const constituents = [
    constituent("A", bars(calendar, a, withYield(a, 0.0001)), { sharesOutstanding: 4e9 }),
    constituent("B", bars(calendar, b), { sharesOutstanding: 1e9 }),
    constituent("C", bars(calendar, c, withYield(c, 0.00005)), {
      currency: "JPY",
      sharesOutstanding: 2e9,
      fx: fxSeries(calendar, randomWalk(random, calendar.length, 0.009, 0.005)),
    }),
    constituent("D", bars(calendar, d), { sharesOutstanding: 5e8 }),
  ];
  const periods: PeriodKey[] = ["1D", "1W", "1M", "3M", "6M", "YTD", "1Y", "ALL"];

  for (const method of ["equal", "market_cap"] as const) {
    for (const rebalance of ["none", "monthly", "annual"] as const) {
      it(`${method} / ${rebalance}: contributions add up to the index's total return`, () => {
        const result = computeIndexSeries(
          indexSpec("2021-01-04", [
            {
              effectiveFrom: "2021-01-04",
              method,
              rebalance,
              members: ["A", "B", "C", "D"].map((id) => ({ id })),
            },
            {
              effectiveFrom: "2023-02-01",
              method,
              rebalance,
              members: ["A", "C", "D"].map((id) => ({ id })),
            },
          ]),
          constituents,
          { includeContributions: true },
        );

        for (const period of periods) {
          const rows = computeContributions(result, period);
          const indexReturn = periodReturn(result.points, period, "total") as number;
          expect(Math.abs(total(rows) - indexReturn), period).toBeLessThan(1e-9);
          for (const row of rows) {
            for (const value of [row.weight, row.averageWeight, row.endWeight, row.contribution]) {
              expect(Number.isFinite(value)).toBe(true);
            }
            expect(row.averageWeight).toBeGreaterThanOrEqual(0);
            expect(row.averageWeight).toBeLessThanOrEqual(1);
          }
          // Largest contribution first.
          for (let i = 1; i < rows.length; i += 1) {
            expect(rows[i - 1].contribution as number).toBeGreaterThanOrEqual(
              rows[i].contribution as number,
            );
          }
        }
        expect(computeContributions(result, "5Y")).toEqual([]);

        // An arbitrary range, checked against the levels directly.
        const rows = computeContributions(result, { from: "2022-06-15", to: "2023-09-20" });
        const level = (date: string) => result.points.find((point) => point.date === date)!.tr;
        expect(
          Math.abs(total(rows) - (level("2023-09-20") / level("2022-06-15") - 1)),
        ).toBeLessThan(1e-9);
        // B left on 2023-02-01 but was held in this range; it is still attributed.
        expect(byId(rows).get("B")!.endWeight).toBe(0);
      });
    }
  }

  it("a constituent's period return is its own total return in the index currency", () => {
    const result = computeIndexSeries(
      indexSpec("2021-01-04", [equalSegment(["A", "B", "C"], "monthly")]),
      constituents,
      { includeContributions: true },
    );
    const rows = byId(computeContributions(result, { from: "2022-01-03", to: "2024-01-02" }));
    const at = (date: string) => calendar.indexOf(date);
    const start = at("2022-01-03");
    const end = at("2024-01-02");

    // A (USD): adjusted close at the end over adjusted close at the start.
    const adjusted = constituents[0].prices;
    expect(rows.get("A")!.periodReturn).toBeCloseTo(
      adjusted[end].adjClose / adjusted[start].adjClose - 1,
      9,
    );
    // C (JPY): the same, converted with the FX rate of each day.
    const yen = constituents[2];
    expect(rows.get("C")!.periodReturn).toBeCloseTo(
      (yen.prices[end].adjClose * yen.fx![end].rate) /
        (yen.prices[start].adjClose * yen.fx![start].rate) -
        1,
      9,
    );
  });
});
