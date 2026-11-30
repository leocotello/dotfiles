/**
 * The index calculation, verified against hand-computed sample data.
 *
 * Every worked example spells out its arithmetic in a comment and checks the result to 1e-9.
 * The second half checks invariants of the method on seeded random data.
 */

import { describe, expect, it } from "vitest";

import { computeIndexSeries } from "./series";
import {
  bars,
  constituent,
  deepFreeze,
  fxSeries,
  indexSpec,
  randomWalk,
  seededRandom,
  weekdays,
} from "./test-helpers";
import type {
  CompositionSegment,
  ConstituentSeries,
  IndexSeriesResult,
  RebalanceFrequency,
  WeightingMethod,
} from "./types";

const TOLERANCE = 1e-9;

function expectNear(actual: number, expected: number, tolerance = TOLERANCE): void {
  expect(Math.abs(actual - expected), `${actual} vs ${expected}`).toBeLessThanOrEqual(tolerance);
}

function expectLevels(actual: readonly number[], expected: readonly number[]): void {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, index) => expectNear(actual[index], value));
}

function expectWeights(actual: Record<string, number>, expected: Record<string, number>): void {
  expect(Object.keys(actual).sort()).toEqual(Object.keys(expected).sort());
  for (const id of Object.keys(expected)) expectNear(actual[id], expected[id]);
}

const pr = (result: IndexSeriesResult) => result.points.map((point) => point.pr);
const tr = (result: IndexSeriesResult) => result.points.map((point) => point.tr);
const dates = (result: IndexSeriesResult) => result.points.map((point) => point.date);

function segment(
  ids: string[],
  method: WeightingMethod = "equal",
  rebalance: RebalanceFrequency = "none",
  effectiveFrom = "2000-01-01",
  targets?: Record<string, number>,
): CompositionSegment {
  return {
    effectiveFrom,
    method,
    rebalance,
    members: ids.map((id) => (targets ? { id, targetWeight: targets[id] } : { id })),
  };
}

/* Three trading days used by the basic examples. */
const D3 = ["2024-01-02", "2024-01-03", "2024-01-04"];
const A = constituent("A", bars(D3, [100, 110, 121]));
const B = constituent("B", bars(D3, [50, 45, 54]));
const C = constituent("C", bars(D3, [20, 25, 30]));

describe("worked examples: weighting", () => {
  it("two stocks, equal weight, buy and hold", () => {
    // Inception 01-02, V = 1000, w = 1/2 each:
    //   units A = 1000 × 0.5 / 100 = 5        units B = 1000 × 0.5 / 50 = 10
    // 01-03: 5 × 110 + 10 × 45 = 550 + 450 = 1000
    // 01-04: 5 × 121 + 10 × 54 = 605 + 540 = 1145
    const result = computeIndexSeries(indexSpec("2024-01-02", [segment(["A", "B"])]), [A, B]);

    expect(dates(result)).toEqual(D3);
    expectLevels(pr(result), [1000, 1000, 1145]);
    expectLevels(tr(result), [1000, 1000, 1145]);
    expect(result.effectiveStart).toBe("2024-01-02");
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({ date: "2024-01-02", type: "inception" });
    expectWeights(result.events[0].weights, { A: 0.5, B: 0.5 });
    // Drifted weights on 01-04: A = 605 / 1145, B = 540 / 1145.
    expectWeights(result.currentWeights, { A: 605 / 1145, B: 540 / 1145 });
    expect(result.warnings).toEqual([]);
  });

  it("three stocks, equal weight, buy and hold", () => {
    // w = 1/3 each, so V_t = 1000 × mean(P_t / P_0):
    // 01-03: 1000 × (110/100 + 45/50 + 25/20) / 3 = 1000 × (1.1 + 0.9 + 1.25) / 3 = 3250 / 3
    // 01-04: 1000 × (1.21 + 1.08 + 1.5) / 3 = 3790 / 3
    const result = computeIndexSeries(indexSpec("2024-01-02", [segment(["A", "B", "C"])]), [
      A,
      B,
      C,
    ]);

    expectLevels(pr(result), [1000, 3250 / 3, 3790 / 3]);
    expectWeights(result.events[0].weights, { A: 1 / 3, B: 1 / 3, C: 1 / 3 });
  });

  it("custom weights 50 / 30 / 20", () => {
    // units A = 500 / 100 = 5      units B = 300 / 50 = 6      units C = 200 / 20 = 10
    // 01-03: 5 × 110 + 6 × 45 + 10 × 25 = 550 + 270 + 250 = 1070
    // 01-04: 5 × 121 + 6 × 54 + 10 × 30 = 605 + 324 + 300 = 1229
    const custom = segment(["A", "B", "C"], "custom", "none", "2024-01-02", {
      A: 0.5,
      B: 0.3,
      C: 0.2,
    });
    const result = computeIndexSeries(indexSpec("2024-01-02", [custom]), [A, B, C]);

    expectLevels(pr(result), [1000, 1070, 1229]);
    expectWeights(result.events[0].weights, { A: 0.5, B: 0.3, C: 0.2 });
    expectWeights(result.currentWeights, { A: 605 / 1229, B: 324 / 1229, C: 300 / 1229 });
  });

  it("market-cap weights", () => {
    // Caps on 01-02: A = 10 × 100 = 1000, B = 60 × 50 = 3000, C = 300 × 20 = 6000 (total 10000)
    //   → w = 0.1 / 0.3 / 0.6
    // units A = 100 / 100 = 1      units B = 300 / 50 = 6      units C = 600 / 20 = 30
    //   (units are proportional to shares outstanding, 10 : 60 : 300, as they must be)
    // 01-03: 110 + 6 × 45 + 30 × 25 = 110 + 270 + 750 = 1130
    // 01-04: 121 + 6 × 54 + 30 × 30 = 121 + 324 + 900 = 1345
    const result = computeIndexSeries(
      indexSpec("2024-01-02", [segment(["A", "B", "C"], "market_cap")]),
      [
        { ...A, sharesOutstanding: 10 },
        { ...B, sharesOutstanding: 60 },
        { ...C, sharesOutstanding: 300 },
      ],
    );

    expectLevels(pr(result), [1000, 1130, 1345]);
    expectWeights(result.events[0].weights, { A: 0.1, B: 0.3, C: 0.6 });
    expect(result.warnings).toEqual([]);
  });

  it("market-cap weights compare caps in the index currency", () => {
    // E trades in EUR: cap = 100 shares × 10 EUR × 2 USD/EUR = 2000 USD.
    // U trades in USD: cap = 20 shares × 100 USD = 2000 USD.  → w = 0.5 / 0.5
    // (Without the conversion the caps would be 1000 vs 2000, i.e. 1/3 vs 2/3.)
    const result = computeIndexSeries(
      indexSpec("2024-01-02", [segment(["E", "U"], "market_cap")]),
      [
        constituent("E", bars(D3, [10, 10, 10]), {
          currency: "EUR",
          fx: fxSeries(D3, [2, 2, 2]),
          sharesOutstanding: 100,
        }),
        constituent("U", bars(D3, [100, 100, 100]), { sharesOutstanding: 20 }),
      ],
    );

    expectWeights(result.events[0].weights, { E: 0.5, U: 0.5 });
  });

  it("market-cap weights: a constituent without a share count gets 1/n", () => {
    // A has no share count → w_A = 1/3. The other 2/3 is split by cap, B 3000 : C 6000
    //   → w_B = 2/3 × 1/3 = 2/9, w_C = 2/3 × 2/3 = 4/9.
    // 01-03: 1000 × (1/3 × 1.1 + 2/9 × 0.9 + 4/9 × 1.25) = 1000 × 10.1 / 9 = 10100 / 9
    const result = computeIndexSeries(
      indexSpec("2024-01-02", [segment(["A", "B", "C"], "market_cap")]),
      [A, { ...B, sharesOutstanding: 60 }, { ...C, sharesOutstanding: 300 }],
    );

    expectWeights(result.events[0].weights, { A: 1 / 3, B: 2 / 9, C: 4 / 9 });
    expectNear(result.points[1].pr, 10100 / 9);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({
      code: "MISSING_SHARES",
      securityId: "A",
      date: "2024-01-02",
    });
  });
});

describe("worked examples: rebalancing", () => {
  // 03-28 is the last trading day of Q1 2024 (03-29 is Good Friday); 04-01 opens Q2.
  const days = ["2024-03-27", "2024-03-28", "2024-04-01", "2024-04-02"];
  const P = constituent("P", bars(days, [100, 150, 165, 165]));
  const Q = constituent("Q", bars(days, [100, 90, 90, 108]));

  it("quarterly rebalance across the quarter boundary", () => {
    // 03-27 inception: units P = 500 / 100 = 5, units Q = 500 / 100 = 5.
    // 03-28: V = 5 × 150 + 5 × 90 = 750 + 450 = 1200. Drifted weights 0.625 / 0.375.
    //        Rebalance at the close, 600 each:
    //          units P: 5 → 600 / 150 = 4          units Q: 5 → 600 / 90 = 6.666…
    // 04-01: 4 × 165 + 6.666… × 90 = 660 + 600 = 1260      (unrebalanced: 825 + 450 = 1275)
    // 04-02: 4 × 165 + 6.666… × 108 = 660 + 720 = 1380     (unrebalanced: 825 + 540 = 1365)
    const result = computeIndexSeries(
      indexSpec("2024-03-27", [segment(["P", "Q"], "equal", "quarterly")]),
      [P, Q],
      { includeContributions: true },
    );

    expectLevels(pr(result), [1000, 1200, 1260, 1380]);
    expect(result.events.map((event) => [event.date, event.type])).toEqual([
      ["2024-03-27", "inception"],
      ["2024-03-28", "rebalance"],
    ]);
    expectWeights(result.events[1].weights, { P: 0.5, Q: 0.5 });
    // The weight series is recorded after the event of the day: back at 50/50 on 03-28.
    expectLevels(result.contributions!.weights.P, [0.5, 0.5, 660 / 1260, 660 / 1380]);
    expectLevels(result.contributions!.weights.Q, [0.5, 0.5, 600 / 1260, 720 / 1380]);
    expectWeights(result.currentWeights, { P: 660 / 1380, Q: 720 / 1380 });
  });

  it("the same data without rebalancing drifts", () => {
    const result = computeIndexSeries(indexSpec("2024-03-27", [segment(["P", "Q"])]), [P, Q]);

    expectLevels(pr(result), [1000, 1200, 1275, 1365]);
    expect(result.events).toHaveLength(1);
  });

  it("the most recent date is a period end only once a later trading day confirms it", () => {
    const quarterly = [segment(["P", "Q"], "equal", "quarterly")];
    const untilQuarterEnd = (constituentSeries: ConstituentSeries) => ({
      ...constituentSeries,
      prices: constituentSeries.prices.slice(0, 2),
    });

    // Data ends on 03-28: nothing proves the quarter is over, so no rebalance yet.
    const open = computeIndexSeries(indexSpec("2024-03-27", quarterly), [
      untilQuarterEnd(P),
      untilQuarterEnd(Q),
    ]);
    expect(open.events.map((event) => event.type)).toEqual(["inception"]);
    expectWeights(open.currentWeights, { P: 0.625, Q: 0.375 });

    // Same end date, but the data shows 04-01 exists: 03-28 was the period end.
    const confirmed = computeIndexSeries(
      indexSpec("2024-03-27", quarterly, { endDate: "2024-03-28" }),
      [P, Q],
    );
    expect(confirmed.events.map((event) => event.type)).toEqual(["inception", "rebalance"]);
    expectWeights(confirmed.currentWeights, { P: 0.5, Q: 0.5 });
    expectLevels(pr(confirmed), [1000, 1200]);
  });

  it("rebalances on the last trading day of each month / quarter / half-year / year", () => {
    const calendar = weekdays("2023-01-02", "2024-12-31");
    const random = seededRandom(7);
    const universe = ["X", "Y", "Z"].map((id) =>
      constituent(id, bars(calendar, randomWalk(random, calendar.length, 50))),
    );
    const rebalanceDates = (frequency: RebalanceFrequency) =>
      computeIndexSeries(
        indexSpec("2023-01-02", [segment(["X", "Y", "Z"], "equal", frequency)]),
        universe,
      )
        .events.filter((event) => event.type === "rebalance")
        .map((event) => event.date);

    // Independent derivation: the last date of every period except the still-open final one.
    const lastOfEach = (periodOf: (date: string) => string) =>
      calendar.filter(
        (date, index) =>
          index + 1 < calendar.length && periodOf(date) !== periodOf(calendar[index + 1]),
      );
    const month = (date: string) => Number(date.slice(5, 7));

    const monthly = rebalanceDates("monthly");
    expect(monthly).toEqual(lastOfEach((date) => date.slice(0, 7)));
    expect(monthly).toHaveLength(23);
    expect(monthly.slice(0, 3)).toEqual(["2023-01-31", "2023-02-28", "2023-03-31"]);
    expect(rebalanceDates("quarterly")).toEqual([
      "2023-03-31",
      "2023-06-30",
      "2023-09-29",
      "2023-12-29",
      "2024-03-29",
      "2024-06-28",
      "2024-09-30",
    ]);
    expect(rebalanceDates("quarterly")).toEqual(
      lastOfEach((date) => `${date.slice(0, 4)}-${Math.ceil(month(date) / 3)}`),
    );
    expect(rebalanceDates("semiannual")).toEqual(["2023-06-30", "2023-12-29", "2024-06-28"]);
    expect(rebalanceDates("annual")).toEqual(["2023-12-29"]);
    expect(rebalanceDates("none")).toEqual([]);
  });
});

describe("worked examples: price return vs total return", () => {
  it("a dividend makes TR exceed PR by exactly the reinvested amount", () => {
    // S pays a dividend of 2 per share, ex-date 01-04; the previous close is 102.
    //   close:    100       102    100    105
    //   adjClose: 100×f     102×f  100    105       with f = 1 − 2/102 = 100/102
    //           = 98.0392…  100    100    105
    // T pays nothing: 50 flat. Equal weight, buy and hold.
    //
    // PR units: S = 500 / 100 = 5, T = 10.
    //   01-03: 5 × 102 + 500 = 1010    01-04: 5 × 100 + 500 = 1000    01-05: 5 × 105 + 500 = 1025
    // TR units: S = 500 / (10000/102) = 5.1, T = 10.
    //   01-03: 5.1 × 100 + 500 = 1010  01-04: 5.1 × 100 + 500 = 1010  01-05: 5.1 × 105 + 500 = 1035.5
    //
    // On the ex-date TR − PR = 10 = 5 shares × 2 dividend. Reinvested at 100 that buys 0.1 share,
    // worth 0.1 × 105 = 10.5 on 01-05: exactly TR − PR.
    const days = ["2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05"];
    const factor = 100 / 102;
    const result = computeIndexSeries(indexSpec("2024-01-02", [segment(["S", "T"])]), [
      constituent("S", bars(days, [100, 102, 100, 105], [100 * factor, 102 * factor, 100, 105])),
      constituent("T", bars(days, [50, 50, 50, 50])),
    ]);

    expectLevels(pr(result), [1000, 1010, 1000, 1025]);
    expectLevels(tr(result), [1000, 1010, 1010, 1035.5]);
    expectNear(result.points[2].tr - result.points[2].pr, 5 * 2);
    expectNear(result.points[3].tr - result.points[3].pr, 0.1 * 105);
    // currentWeights are on the TR basis: S = 535.5 / 1035.5.
    expectWeights(result.currentWeights, { S: 535.5 / 1035.5, T: 500 / 1035.5 });
  });
});

describe("worked examples: currency conversion", () => {
  const days = ["2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05"];
  const U = constituent("U", bars(days, [100, 100, 100, 100]));

  it("converts with a moving rate and forward-fills both prices and rates", () => {
    // E trades in EUR. USD per EUR: 1.10, 1.21, (none published), 1.331.
    //   EUR close: 10, 10, 11, (market closed)
    //   USD price: 10 × 1.10 = 11 | 10 × 1.21 = 12.1 | 11 × 1.21 = 13.31 | 11 × 1.331 = 14.641
    //              (01-04 reuses the 01-03 rate; 01-05 reuses the 01-04 close)
    // Inception: units E = 500 / 11 = 45.4545…, units U = 5.
    //   01-03: 45.4545… × 12.1 + 500 = 550 + 500 = 1050       (pure FX move)
    //   01-04: 45.4545… × 13.31 + 500 = 605 + 500 = 1105      (price move)
    //   01-05: 45.4545… × 14.641 + 500 = 665.5 + 500 = 1165.5 (FX move on a day E did not trade)
    const E = constituent("E", bars(days, [10, 10, 11, null]), {
      currency: "EUR",
      fx: fxSeries(days, [1.1, 1.21, null, 1.331]),
    });
    const result = computeIndexSeries(indexSpec("2024-01-02", [segment(["E", "U"])]), [E, U]);

    expectLevels(pr(result), [1000, 1050, 1105, 1165.5]);
    expectLevels(tr(result), [1000, 1050, 1105, 1165.5]);
    expect(result.warnings).toEqual([]);
  });

  it("ignores an FX series for a constituent already in the index currency", () => {
    const result = computeIndexSeries(indexSpec("2024-01-02", [segment(["U", "V"])]), [
      U,
      constituent("V", bars(days, [10, 11, 12, 13]), {
        currency: "usd",
        fx: fxSeries(days, [5, 5, 5, 5]),
      }),
    ]);

    // V: 500 / 10 = 50 units → 500, 550, 600, 650.
    expectLevels(pr(result), [1000, 1050, 1100, 1150]);
  });

  it("leaves out a foreign constituent without exchange rates and says so", () => {
    const E = constituent("E", bars(days, [10, 10, 11, 12]), { currency: "EUR", label: "Euro Co" });
    const result = computeIndexSeries(indexSpec("2024-01-02", [segment(["E", "U"])]), [E, U]);

    // U alone carries the index (weight 1) and is flat.
    expectLevels(pr(result), [1000, 1000, 1000, 1000]);
    expectWeights(result.currentWeights, { E: 0, U: 1 });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({ code: "MISSING_FX", securityId: "E" });
    expect(result.warnings[0].message).toContain("Euro Co");
  });
});

describe("worked examples: different holiday calendars", () => {
  const days = ["2024-07-03", "2024-07-04", "2024-07-05"];
  // N is closed on 07-04 (US holiday); T trades every day.
  const N = constituent("N", bars(days, [100, null, 110]));
  const T = constituent("T", bars(days, [200, 220, 210]));

  it("forward-fills the closed market on days the other one trades", () => {
    // Inception 07-03: units N = 5, units T = 2.5.
    // 07-04: N has no bar → 100 carried forward: 5 × 100 + 2.5 × 220 = 500 + 550 = 1050
    // 07-05: 5 × 110 + 2.5 × 210 = 550 + 525 = 1075
    const result = computeIndexSeries(indexSpec("2024-07-03", [segment(["N", "T"])]), [N, T]);

    expect(dates(result)).toEqual(days);
    expectLevels(pr(result), [1000, 1050, 1075]);
  });

  it("starts on a day one market is closed, using that market's previous close", () => {
    // Start 07-04: T trades, N is closed but has a close from 07-03 (100), so both enter.
    //   units N = 500 / 100 = 5, units T = 500 / 220 = 2.2727…
    // 07-05: 5 × 110 + 2.2727… × 210 = 550 + 477.2727… = 1027.2727…
    const result = computeIndexSeries(indexSpec("2024-07-04", [segment(["N", "T"])]), [N, T]);

    expect(result.effectiveStart).toBe("2024-07-04");
    expectLevels(pr(result), [1000, 550 + (500 / 220) * 210]);
    expectWeights(result.events[0].weights, { N: 0.5, T: 0.5 });
    expect(result.warnings).toEqual([]);
  });

  it("moves the start to the first trading day without a warning for an ordinary closure", () => {
    const result = computeIndexSeries(indexSpec("2024-06-29", [segment(["N", "T"])]), [N, T]);

    expect(result.effectiveStart).toBe("2024-07-03");
    expect(result.points[0]).toEqual({ date: "2024-07-03", pr: 1000, tr: 1000 });
    expect(result.warnings).toEqual([]);
  });

  it("warns when the data starts well after the requested start", () => {
    const result = computeIndexSeries(indexSpec("2024-01-01", [segment(["N", "T"])]), [N, T]);

    expect(result.effectiveStart).toBe("2024-07-03");
    expect(result.warnings.map((warning) => warning.code)).toEqual(["START_CLAMPED"]);
    expect(result.warnings[0].date).toBe("2024-07-03");
  });
});

describe("worked examples: late entrants", () => {
  const days = ["2024-03-26", "2024-03-27", "2024-03-28", "2024-04-01", "2024-04-02"];
  const A1 = constituent("A", bars(days, [100, 110, 110, 121, 121]));
  const B1 = constituent("B", bars(days, [100, 100, 100, 100, 110]));
  // L lists on 03-27.
  const L = constituent("L", bars(days, [null, 50, 55, 55, 66]), { label: "Late Co" });

  it("joins at the next scheduled rebalance; until then its weight is spread pro rata", () => {
    // 03-26 inception without L: targets 1/3 each, spread over A and B → 1/2 each.
    //        units A = 5, units B = 5.
    // 03-27: 5 × 110 + 5 × 100 = 1050. L has a price now but waits for the rebalance.
    // 03-28: 5 × 110 + 5 × 100 = 1050. Quarter end → rebalance to 1/3 each = 350:
    //        units A = 350 / 110 = 3.1818…, units B = 350 / 100 = 3.5, units L = 350 / 55 = 6.3636…
    // 04-01: 3.1818… × 121 + 3.5 × 100 + 6.3636… × 55 = 385 + 350 + 350 = 1085
    // 04-02: 385 + 3.5 × 110 + 6.3636… × 66 = 385 + 385 + 420 = 1190
    const result = computeIndexSeries(
      indexSpec("2024-03-26", [segment(["A", "B", "L"], "equal", "quarterly")]),
      [A1, B1, L],
      { includeContributions: true },
    );

    expectLevels(pr(result), [1000, 1050, 1050, 1085, 1190]);
    expect(result.events.map((event) => [event.date, event.type])).toEqual([
      ["2024-03-26", "inception"],
      ["2024-03-28", "rebalance"],
    ]);
    expectWeights(result.events[0].weights, { A: 0.5, B: 0.5, L: 0 });
    expectWeights(result.events[1].weights, { A: 1 / 3, B: 1 / 3, L: 1 / 3 });
    expect(result.events[1].note).toContain("Late Co joined");

    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({
      code: "LATE_ENTRY",
      securityId: "L",
      date: "2024-03-28",
    });
    expect(result.warnings[0].message).toContain("2024-03-27");

    // Nothing is invented before L's first bar: no weight and no contribution until it joins.
    expectLevels(result.contributions!.weights.L, [0, 0, 1 / 3, 350 / 1085, 420 / 1190]);
    expectLevels(result.contributions!.cumulative.L, [0, 0, 0, 0, 70]);
  });

  it("joins on its first trading day when the index is never rebalanced", () => {
    // 03-26 inception: units A = 5, units B = 5.
    // 03-27: V = 5 × 110 + 5 × 100 = 1050. L's first price (50): it receives its target 1/3 of
    //        V = 350 → 7 units; A and B are scaled by 2/3 → 3.333… units each.
    //        Weights after: A = 3.333… × 110 / 1050 = 22/63, B = 20/63, L = 21/63.
    // 03-28: 3.333… × 110 + 3.333… × 100 + 7 × 55 = 366.666… + 333.333… + 385 = 1085
    // 04-01: 3.333… × 121 + 333.333… + 385 = 403.333… + 333.333… + 385 = 1121.666…
    // 04-02: 403.333… + 3.333… × 110 + 7 × 66 = 403.333… + 366.666… + 462 = 1232
    const result = computeIndexSeries(indexSpec("2024-03-26", [segment(["A", "B", "L"])]), [
      A1,
      B1,
      L,
    ]);

    expectLevels(pr(result), [1000, 1050, 1085, 3365 / 3, 1232]);
    expect(result.events.map((event) => [event.date, event.type])).toEqual([
      ["2024-03-26", "inception"],
      ["2024-03-27", "entry"],
    ]);
    expectWeights(result.events[1].weights, { A: 22 / 63, B: 20 / 63, L: 21 / 63 });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({
      code: "LATE_ENTRY",
      securityId: "L",
      date: "2024-03-27",
    });
  });

  it("uses custom targets for the pro-rata spread and for the entry", () => {
    // Targets A 0.5, B 0.3, L 0.2. Without L: A = 0.5 / 0.8 = 0.625, B = 0.375.
    //        units A = 6.25, units B = 3.75.
    // 03-27: V = 6.25 × 110 + 3.75 × 100 = 687.5 + 375 = 1062.5. L enters with 0.2:
    //        A = 687.5 × 0.8 / 1062.5 = 550 / 1062.5, B = 300 / 1062.5, L = 0.2.
    const custom = segment(["A", "B", "L"], "custom", "none", "2024-03-26", {
      A: 0.5,
      B: 0.3,
      L: 0.2,
    });
    const result = computeIndexSeries(indexSpec("2024-03-26", [custom]), [A1, B1, L]);

    expectWeights(result.events[0].weights, { A: 0.625, B: 0.375, L: 0 });
    expectNear(result.points[1].pr, 1062.5);
    expectWeights(result.events[1].weights, { A: 550 / 1062.5, B: 300 / 1062.5, L: 0.2 });
  });

  it("reports a late entrant that is still waiting for its rebalance", () => {
    const result = computeIndexSeries(
      indexSpec("2024-03-26", [segment(["A", "B", "L"], "equal", "annual")]),
      [A1, B1, L],
    );

    // No year end in the data: L never joins, the index is A and B only (5 units each).
    expectLevels(pr(result), [1000, 1050, 1050, 1105, 1155]);
    expectWeights(result.currentWeights, { A: 605 / 1155, B: 550 / 1155, L: 0 });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({
      code: "LATE_ENTRY",
      securityId: "L",
      date: "2024-03-27",
    });
    expect(result.warnings[0].message).toContain("next scheduled rebalance");
  });

  it("reports a constituent with no data at all and spreads its weight", () => {
    const result = computeIndexSeries(indexSpec("2024-03-26", [segment(["A", "B", "GHOST"])]), [
      A1,
      B1,
    ]);

    expectLevels(pr(result), [1000, 1050, 1050, 1105, 1155]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({ code: "NO_DATA", securityId: "GHOST" });
  });
});

describe("worked examples: reconstitution", () => {
  const days = ["2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05"];
  const R = constituent("R", bars(days, [100, 110, 120, 132]));
  // S collapses the day after it leaves: that must not touch the index.
  const S = constituent("S", bars(days, [50, 55, 60, 30]));
  const N = constituent("N", bars(days, [10, 10, 10, 11]));

  it("swaps a member at the close of the first trading day on or after effectiveFrom", () => {
    // Version 1 (R, S): units R = 5, units S = 10.
    // 01-03: 5 × 110 + 10 × 55 = 550 + 550 = 1100
    // 01-04: 5 × 120 + 10 × 60 = 600 + 600 = 1200. Version 2 (R, N) takes effect: S is sold at
    //        60, and 1200 is split 600 / 600 → units R = 600 / 120 = 5, units N = 600 / 10 = 60.
    // 01-05: 5 × 132 + 60 × 11 = 660 + 660 = 1320
    const result = computeIndexSeries(
      indexSpec("2024-01-02", [
        segment(["R", "S"], "equal", "none", "2024-01-02"),
        segment(["R", "N"], "equal", "none", "2024-01-04"),
      ]),
      [R, S, N],
      { includeContributions: true },
    );

    expectLevels(pr(result), [1000, 1100, 1200, 1320]);
    expect(result.events.map((event) => [event.date, event.type])).toEqual([
      ["2024-01-02", "inception"],
      ["2024-01-04", "reconstitution"],
    ]);
    expectWeights(result.events[1].weights, { R: 0.5, N: 0.5 });
    expect(result.events[1].note).toBe("Composition updated. Added: N. Removed: S.");
    expectWeights(result.currentWeights, { R: 0.5, N: 0.5 });
    // S earned 10 × (60 − 50) = 100 index points while held and nothing after it left.
    expectLevels(result.contributions!.cumulative.S, [0, 50, 100, 100]);
    expectLevels(result.contributions!.weights.S, [0.5, 0.5, 0, 0]);
    expect(result.warnings).toEqual([]);
  });

  it("waits for the first trading day when effectiveFrom falls on a weekend", () => {
    const longer = [...days, "2024-01-08", "2024-01-09"];
    const result = computeIndexSeries(
      indexSpec("2024-01-02", [
        segment(["R", "S"], "equal", "none", "2024-01-02"),
        segment(["R", "N"], "equal", "none", "2024-01-06"),
      ]),
      [
        constituent("R", bars(longer, [100, 110, 120, 132, 132, 132])),
        constituent("S", bars(longer, [50, 55, 60, 30, 30, 60])),
        constituent("N", bars(longer, [10, 10, 10, 11, 11, 22])),
      ],
    );

    // 01-05: 5 × 132 + 10 × 30 = 960 (S is still a member and takes the loss).
    // 01-08: still 960 → reconstitution: 480 each → units R = 480 / 132, units N = 480 / 11.
    // 01-09: 480 + 480 × 22 / 11 = 480 + 960 = 1440 (S doubling no longer matters).
    expectLevels(pr(result), [1000, 1100, 1200, 960, 960, 1440]);
    expect(result.events[1]).toMatchObject({ date: "2024-01-08", type: "reconstitution" });
  });

  it("applies a change of method to the same members", () => {
    const result = computeIndexSeries(
      indexSpec("2024-01-02", [
        segment(["R", "S"], "equal", "none", "2024-01-02"),
        segment(["R", "S"], "custom", "none", "2024-01-03", { R: 0.9, S: 0.1 }),
      ]),
      [R, S],
    );

    // 01-03: 1100 → units R = 990 / 110 = 9, units S = 110 / 55 = 2.
    // 01-04: 9 × 120 + 2 × 60 = 1200.   01-05: 9 × 132 + 2 × 30 = 1188 + 60 = 1248.
    expectLevels(pr(result), [1000, 1100, 1200, 1248]);
    expect(result.events[1].note).toContain("Same members");
  });

  it("uses the version in force on the start date when earlier versions exist", () => {
    const result = computeIndexSeries(
      indexSpec("2024-01-04", [
        segment(["R", "S"], "equal", "none", "2023-01-01"),
        segment(["R", "N"], "equal", "none", "2024-01-03"),
      ]),
      [R, S, N],
    );

    // Starts on 01-04 directly with R and N: 5 × 132 / 120 … = 500 × 1.1 + 500 × 1.1 = 1100.
    expectLevels(pr(result), [1000, 1100]);
    expect(result.events.map((event) => event.type)).toEqual(["inception"]);
    expectWeights(result.currentWeights, { R: 0.5, N: 0.5 });
  });
});

describe("worked examples: reconstitution across calendars and data gaps", () => {
  it("switches on the first index date even when the incoming market is closed that day", () => {
    // Version 1 holds X; version 2 (Y only) is effective from 07-05, a day Y does not trade.
    //   X: 100, 110, 120, 130        Y: 50, 50, (closed), 60
    // 07-05 is an index date because the outgoing X trades: V = 10 × 120 = 1200. Y takes over
    //   at its latest close (50, carried forward): 1200 / 50 = 24 units.
    // 07-08: 24 × 60 = 1440
    const four = ["2024-07-03", "2024-07-04", "2024-07-05", "2024-07-08"];
    const result = computeIndexSeries(
      indexSpec("2024-07-03", [
        segment(["X"], "equal", "none", "2024-07-03"),
        segment(["Y"], "equal", "none", "2024-07-05"),
      ]),
      [
        constituent("X", bars(four, [100, 110, 120, 130])),
        constituent("Y", bars(four, [50, 50, null, 60])),
      ],
    );

    expectLevels(pr(result), [1000, 1100, 1200, 1440]);
    expect(result.events[1]).toMatchObject({ date: "2024-07-05", type: "reconstitution" });
  });

  it("does not count a day on which only a former member trades", () => {
    // After the switch to Y on 07-04, X trading on 07-05 (Y closed) is not an index date.
    const four = ["2024-07-03", "2024-07-04", "2024-07-05", "2024-07-08"];
    const result = computeIndexSeries(
      indexSpec("2024-07-03", [
        segment(["X"], "equal", "none", "2024-07-03"),
        segment(["Y"], "equal", "none", "2024-07-04"),
      ]),
      [
        constituent("X", bars(four, [100, 110, 120, 130])),
        constituent("Y", bars(four, [50, 55, null, 66])),
      ],
    );

    // 07-04: 1100 → 20 units of Y at 55. 07-08: 20 × 66 = 1320.
    expect(dates(result)).toEqual(["2024-07-03", "2024-07-04", "2024-07-08"]);
    expectLevels(pr(result), [1000, 1100, 1320]);
  });

  const calendar = weekdays("2024-01-02", "2024-02-09");
  const X = constituent(
    "X",
    bars(
      calendar,
      calendar.map((_, index) => 100 + index),
    ),
  );
  const Z = constituent(
    "Z",
    bars(
      calendar,
      calendar.map(() => 40),
    ),
  );
  const versions = [
    segment(["X", "Z"], "equal", "monthly", "2024-01-02"),
    segment(["NEWCO"], "equal", "monthly", "2024-01-20"),
  ];

  it("keeps the previous version in force, schedule included, until the new one has a price", () => {
    // NEWCO only lists on 02-05. Until then X and Z stay, and are rebalanced at the end of
    // January as scheduled. There is no hole in the series.
    const newco = constituent(
      "NEWCO",
      bars(calendar.slice(calendar.indexOf("2024-02-05")), [10, 11, 12, 13, 14]),
    );
    const result = computeIndexSeries(indexSpec("2024-01-02", versions), [X, Z, newco]);

    expect(dates(result)).toEqual(calendar);
    expect(result.events.map((event) => [event.date, event.type])).toEqual([
      ["2024-01-02", "inception"],
      ["2024-01-31", "rebalance"],
      ["2024-02-05", "reconstitution"],
    ]);
    // From 02-05 the index is NEWCO alone: 10 → 14 = +40% on the 02-05 level.
    const at = calendar.indexOf("2024-02-05");
    expectNear(result.points[result.points.length - 1].pr, result.points[at].pr * 1.4);
    expectWeights(result.currentWeights, { NEWCO: 1 });
    expect(result.warnings).toEqual([]);
  });

  it("says so when a new version never gets a price", () => {
    const result = computeIndexSeries(indexSpec("2024-01-02", versions), [X, Z]);

    expect(dates(result)).toEqual(calendar);
    expect(result.events.map((event) => event.type)).toEqual(["inception", "rebalance"]);
    expect(Object.keys(result.currentWeights).sort()).toEqual(["X", "Z"]);
    expect(result.warnings.map((warning) => [warning.code, warning.securityId])).toEqual([
      ["NO_DATA", "NEWCO"],
      ["NO_DATA", undefined],
    ]);
    expect(result.warnings[1].message).toContain("previous composition remains in force");
  });
});

describe("worked examples: a constituent that stops trading", () => {
  const calendar = weekdays("2024-01-02", "2024-02-15");
  const living = constituent(
    "LIVE",
    bars(
      calendar,
      calendar.map((_, index) => 100 + index),
    ),
  );

  it("carries the last price forward and raises STALE_PRICE", () => {
    // GONE trades until 01-10 (last close 80, 5 units from 500 / 100), then never again.
    const gone = constituent("GONE", bars(calendar.slice(0, 7), [100, 95, 90, 88, 85, 82, 80]), {
      label: "Gone Inc",
    });
    const result = computeIndexSeries(indexSpec("2024-01-02", [segment(["LIVE", "GONE"])]), [
      living,
      gone,
    ]);

    expect(calendar[6]).toBe("2024-01-10");
    const lastLive = 100 + calendar.length - 1;
    // Final level: 5 × lastLive + 5 × 80 (the 01-10 close, carried forward).
    expectNear(result.points[result.points.length - 1].pr, 5 * lastLive + 5 * 80);
    expect(dates(result)).toEqual(calendar);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({
      code: "STALE_PRICE",
      securityId: "GONE",
      date: "2024-01-10",
    });
    expect(result.warnings[0].message).toContain("Gone Inc");
  });

  it("does not flag an ordinary closure of up to 10 days", () => {
    // Bars on 01-02…01-10 and again from 01-19: a 9-day gap (e.g. a long holiday).
    const closes = calendar.map((date, index) =>
      date > "2024-01-10" && date < "2024-01-19" ? null : 50 + index,
    );
    const result = computeIndexSeries(indexSpec("2024-01-02", [segment(["LIVE", "PAUSE"])]), [
      living,
      constituent("PAUSE", bars(calendar, closes)),
    ]);

    expect(result.warnings).toEqual([]);
  });
});

describe("input handling", () => {
  it("returns an empty, explained result when nothing has a price", () => {
    const result = computeIndexSeries(indexSpec("2024-01-02", [segment(["A", "B"])]), []);

    expect(result.points).toEqual([]);
    expect(result.effectiveStart).toBeNull();
    expect(result.events).toEqual([]);
    expect(result.currentWeights).toEqual({});
    expect(result.warnings.map((warning) => warning.code)).toEqual(["NO_DATA"]);
    expect(result.warnings[0].securityId).toBeUndefined();
  });

  it("returns an empty result when all data lies after the end date", () => {
    const result = computeIndexSeries(
      indexSpec("2023-01-02", [segment(["A", "B"])], { endDate: "2023-12-29" }),
      [A, B],
    );

    expect(result.points).toEqual([]);
    expect(result.warnings.map((warning) => warning.code)).toEqual(["NO_DATA"]);
  });

  it("flags a single-point history", () => {
    const result = computeIndexSeries(
      indexSpec("2024-01-02", [segment(["A", "B"])], { endDate: "2024-01-02" }),
      [A, B],
    );

    expect(result.points).toEqual([{ date: "2024-01-02", pr: 1000, tr: 1000 }]);
    expect(result.warnings.map((warning) => warning.code)).toEqual(["SHORT_HISTORY"]);
  });

  it("honours endDate and ignores constituents that no segment references", () => {
    const result = computeIndexSeries(
      indexSpec("2024-01-02", [segment(["A", "B"])], { endDate: "2024-01-03" }),
      [A, B, C],
    );

    expect(dates(result)).toEqual(["2024-01-02", "2024-01-03"]);
    expect(Object.keys(result.currentWeights).sort()).toEqual(["A", "B"]);
  });

  it("skips unusable bars and repairs unsorted or duplicated input", () => {
    const messy: ConstituentSeries = {
      id: "A",
      currency: "USD",
      prices: [
        { date: "2024-01-04", close: 121, adjClose: 121 },
        { date: "2024-01-02", close: 100, adjClose: 100 },
        { date: "2024-01-03", close: Number.NaN, adjClose: 110 },
        { date: "2024-01-03", close: 999, adjClose: 999 },
        { date: "2024-01-03", close: 110, adjClose: 110 },
        { date: "not-a-date", close: 1, adjClose: 1 },
        { date: "2024-01-05", close: 0, adjClose: 0 },
        { date: "2024-01-06", close: -5, adjClose: 5 },
        { date: "2024-01-07", close: Number.POSITIVE_INFINITY, adjClose: 5 },
      ],
    };
    const result = computeIndexSeries(indexSpec("2024-01-02", [segment(["A", "B"])]), [messy, B]);

    expectLevels(pr(result), [1000, 1000, 1145]);
  });

  it("rejects a malformed spec", () => {
    const valid = segment(["A", "B"]);
    expect(() => computeIndexSeries(indexSpec("2024-01-02", []), [A, B])).toThrow(RangeError);
    expect(() =>
      computeIndexSeries(indexSpec("2024-01-02", [valid], { baseValue: 0 }), [A, B]),
    ).toThrow(RangeError);
    expect(() =>
      computeIndexSeries(indexSpec("2024-01-02", [valid], { baseValue: Number.NaN }), [A, B]),
    ).toThrow(RangeError);
    expect(() => computeIndexSeries(indexSpec("2024-02-30", [valid]), [A, B])).toThrow(RangeError);
    expect(() =>
      computeIndexSeries(indexSpec("2024-01-02", [{ ...valid, effectiveFrom: "soon" }]), [A, B]),
    ).toThrow(RangeError);
  });
});

describe("worked examples: edge cases of entry and exit", () => {
  const days = ["2024-03-26", "2024-03-27", "2024-03-28", "2024-04-01", "2024-04-02"];
  const A2 = constituent("A", bars(days, [100, 110, 110, 121, 121]));
  const B2 = constituent("B", bars(days, [100, 100, 100, 100, 110]));
  const L2 = constituent("L", bars(days, [null, 50, 55, 55, 66]), { label: "Late Co" });

  it("a foreign constituent whose exchange rates start late joins when it can be converted", () => {
    // E has EUR prices from day 1 but USD/EUR rates only from day 3, so it has no USD price
    // before then. U is flat at 100.
    // Days 1–2: U alone, 10 units, V = 1000.
    // Day 3: E = 11 × 1.2 = 13.2 USD. Entry with target 1/2: units E = 500 / 13.2, U → 5 units.
    // Day 4: E = 12 × 1.2 = 14.4 → 500 × 14.4 / 13.2 + 500 = 545.4545… + 500 = 11500 / 11
    const four = ["2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05"];
    const result = computeIndexSeries(indexSpec("2024-01-02", [segment(["E", "U"])]), [
      constituent("E", bars(four, [10, 10, 11, 12]), {
        currency: "EUR",
        fx: fxSeries(four, [null, null, 1.2, 1.2]),
      }),
      constituent("U", bars(four, [100, 100, 100, 100])),
    ]);

    expectLevels(pr(result), [1000, 1000, 1000, 11500 / 11]);
    expect(result.events.map((event) => [event.date, event.type])).toEqual([
      ["2024-01-02", "inception"],
      ["2024-01-04", "entry"],
    ]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({ code: "LATE_ENTRY", securityId: "E" });
    expect(result.warnings[0].message).toContain("no USD price before 2024-01-04");
  });

  it("does not start on a day whose only bar cannot be converted yet", () => {
    // 01-02: only E trades, but there is no EUR rate before 01-04, so nothing has a USD price
    // and the index cannot start. It starts on 01-03 with U alone; E joins on 01-04.
    const four = ["2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05"];
    const result = computeIndexSeries(indexSpec("2024-01-02", [segment(["E", "U"])]), [
      constituent("E", bars(four, [10, 10, 11, 12]), {
        currency: "EUR",
        fx: fxSeries(four, [null, null, 1.2, 1.2]),
      }),
      constituent("U", bars(four, [null, 100, 100, 100])),
    ]);

    expect(result.effectiveStart).toBe("2024-01-03");
    expect(dates(result)).toEqual(["2024-01-03", "2024-01-04", "2024-01-05"]);
    expectLevels(pr(result), [1000, 1000, 11500 / 11]);
    expectWeights(result.events[0].weights, { E: 0, U: 1 });
  });

  it("market-cap entry without rebalancing keeps the weights proportional to market cap", () => {
    // Inception: caps A = 10 × 100, B = 10 × 100 → 0.5 / 0.5, 5 units each.
    // 03-27: V = 550 + 500 = 1050. Caps: A = 10 × 110 = 1100, B = 1000, L = 20 × 50 = 1000.
    //        L enters with 1000 / 3100; A and B are scaled by 2100 / 3100:
    //        A = 550 × 21/31 / 1050 = 11/31, B = 500 × 21/31 / 1050 = 10/31, L = 10/31.
    const result = computeIndexSeries(
      indexSpec("2024-03-26", [segment(["A", "B", "L"], "market_cap")]),
      [
        { ...A2, sharesOutstanding: 10 },
        { ...B2, sharesOutstanding: 10 },
        { ...L2, sharesOutstanding: 20 },
      ],
    );

    expectWeights(result.events[1].weights, { A: 11 / 31, B: 10 / 31, L: 10 / 31 });
    expectNear(result.points[1].pr, 1050);
  });

  it("a late entrant joins at a reconstitution that happens first", () => {
    // Version 1 (A, B, L) rebalances annually, so L would wait until the year end. Version 2
    // (A, L) takes effect on 04-01: V = 5 × 121 + 5 × 100 = 1105 → 552.5 each.
    // 04-02: A unchanged = 552.5, L = 552.5 × 66 / 55 = 663 → 1215.5
    const result = computeIndexSeries(
      indexSpec("2024-03-26", [
        segment(["A", "B", "L"], "equal", "annual", "2024-03-26"),
        segment(["A", "L"], "equal", "annual", "2024-04-01"),
      ]),
      [A2, B2, L2],
    );

    expectLevels(pr(result), [1000, 1050, 1050, 1105, 1215.5]);
    expect(result.events[1]).toMatchObject({
      date: "2024-04-01",
      type: "reconstitution",
      note: "Composition updated. Removed: B.",
    });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({
      code: "LATE_ENTRY",
      securityId: "L",
      date: "2024-04-01",
    });
    expect(result.warnings[0].message).toContain("when the composition was updated");
  });

  it("a late entrant that is removed before it could join is reported and never held", () => {
    // Version 2 (A, B) takes effect on 03-28, the day L would have joined at the quarter end.
    // 03-28: V = 1050 → 525 each: units A = 525 / 110, units B = 5.25.
    // 04-01: 525 × 121 / 110 + 525 = 577.5 + 525 = 1102.5      04-02: 577.5 + 5.25 × 110 = 1155
    const result = computeIndexSeries(
      indexSpec("2024-03-26", [
        segment(["A", "B", "L"], "equal", "quarterly", "2024-03-26"),
        segment(["A", "B"], "equal", "quarterly", "2024-03-28"),
      ]),
      [A2, B2, L2],
      { includeContributions: true },
    );

    expectLevels(pr(result), [1000, 1050, 1050, 1102.5, 1155]);
    expect(result.events.map((event) => event.type)).toEqual(["inception", "reconstitution"]);
    expect(result.events[1].note).toBe("Composition updated. Removed: Late Co.");
    expect(result.contributions!.cumulative.L).toBeUndefined();
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({ code: "LATE_ENTRY", securityId: "L" });
    expect(result.warnings[0].message).toContain("never part of the index");
  });

  it("a version that is not in force yet changes nothing", () => {
    const result = computeIndexSeries(
      indexSpec("2024-03-26", [
        segment(["A", "B"], "equal", "none", "2024-03-26"),
        segment(["A", "FUTURE"], "equal", "none", "2030-01-01"),
      ]),
      [A2, B2],
    );

    expectLevels(pr(result), [1000, 1050, 1050, 1105, 1155]);
    expect(result.events).toHaveLength(1);
    expect(result.warnings).toEqual([]);
    expect(Object.keys(result.currentWeights).sort()).toEqual(["A", "B"]);
  });

  it("a constituent whose prices ended before the start is carried at its last price and flagged", () => {
    // OLD last traded on 2023-06-30 at 40: 500 / 40 = 12.5 units, worth 500 throughout.
    const three = ["2024-01-02", "2024-01-03", "2024-01-04"];
    const result = computeIndexSeries(indexSpec("2024-01-02", [segment(["A", "OLD"])]), [
      constituent("A", bars(three, [100, 110, 121])),
      constituent("OLD", bars(["2023-06-30"], [40])),
    ]);

    expectLevels(pr(result), [1000, 1050, 1105]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({
      code: "STALE_PRICE",
      securityId: "OLD",
      date: "2023-06-30",
    });
  });
});

/* ------------------------------------ properties ------------------------------------- */

const CALENDAR = weekdays("2022-01-03", "2024-06-28");

/**
 * A seeded universe with the awkward features real data has: dividends (adjClose below close),
 * a different holiday calendar (random missing bars), a listing after the start, a foreign
 * currency with its own gaps, and market-cap inputs.
 */
function universe(
  seed: number,
  options: { dividends?: boolean; gaps?: boolean; late?: boolean } = {},
) {
  const { dividends = true, gaps = true, late = true } = options;
  const random = seededRandom(seed);
  const walk = (start: number) => randomWalk(random, CALENDAR.length, start);
  const withDividends = (closes: number[], yieldPerDay: number) =>
    closes.map((close, index) => close * (1 - yieldPerDay) ** (CALENDAR.length - 1 - index));
  const build = (closes: (number | null)[], yieldPerDay: number) =>
    bars(
      CALENDAR,
      closes,
      dividends
        ? withDividends(
            closes.map((close) => close ?? 1),
            yieldPerDay,
          ).map((adj, index) => (closes[index] === null ? null : adj))
        : undefined,
    );
  const holes = (closes: number[], share: number) =>
    closes.map((close, index) => (gaps && index > 0 && random() < share ? null : close));

  const constituents: ConstituentSeries[] = [
    constituent("U1", build(walk(120), 0.0001), { sharesOutstanding: 5e9 }),
    constituent("U2", build(walk(40), 0), { sharesOutstanding: 2e9 }),
    constituent("U3", build(holes(walk(300), 0.03), 0.00005), { sharesOutstanding: 8e8 }),
    constituent("J1", build(holes(walk(2500), 0.04), 0.00008), {
      currency: "JPY",
      sharesOutstanding: 3e9,
      fx: fxSeries(CALENDAR, holes(randomWalk(random, CALENDAR.length, 0.0085, 0.006), 0.02)),
    }),
    constituent(
      "NEW",
      build(
        walk(25).map((close, index) => (late && CALENDAR[index] < "2022-09-15" ? null : close)),
        0,
      ),
      { sharesOutstanding: 1e9 },
    ),
  ];
  return { constituents, ids: constituents.map((item) => item.id) };
}

const METHODS: WeightingMethod[] = ["equal", "custom", "market_cap"];
const FREQUENCIES: RebalanceFrequency[] = ["none", "monthly", "quarterly", "semiannual", "annual"];
const CUSTOM_TARGETS = { U1: 0.35, U2: 0.25, U3: 0.2, J1: 0.15, NEW: 0.05 };

function allNumbers(result: IndexSeriesResult): number[] {
  const numbers: number[] = [];
  for (const point of result.points) numbers.push(point.pr, point.tr);
  for (const event of result.events) numbers.push(...Object.values(event.weights));
  numbers.push(...Object.values(result.currentWeights));
  for (const series of Object.values(result.contributions?.cumulative ?? {}))
    numbers.push(...series);
  for (const series of Object.values(result.contributions?.weights ?? {})) numbers.push(...series);
  return numbers;
}

describe("properties", () => {
  const { constituents, ids } = universe(42);
  const versions = (method: WeightingMethod, rebalance: RebalanceFrequency) => [
    segment(ids, method, rebalance, "2022-01-03", CUSTOM_TARGETS),
    // A later version drops U2 and changes nothing else.
    segment(
      ids.filter((id) => id !== "U2"),
      method,
      rebalance,
      "2023-08-15",
      CUSTOM_TARGETS,
    ),
  ];

  for (const method of METHODS) {
    for (const rebalance of FREQUENCIES) {
      it(`${method} / ${rebalance}: weights sum to 1 after every event and nothing is NaN`, () => {
        const result = computeIndexSeries(
          indexSpec("2022-01-03", versions(method, rebalance)),
          constituents,
          { includeContributions: true },
        );

        expect(result.points.length).toBe(CALENDAR.length);
        expect(result.events.length).toBeGreaterThanOrEqual(3);
        for (const event of result.events) {
          const weights = Object.values(event.weights);
          expectNear(
            weights.reduce((sum, weight) => sum + weight, 0),
            1,
            1e-12,
          );
          for (const weight of weights) {
            expect(weight).toBeGreaterThanOrEqual(0);
            expect(weight).toBeLessThanOrEqual(1);
          }
        }
        expectNear(
          Object.values(result.currentWeights).reduce((sum, weight) => sum + weight, 0),
          1,
          1e-12,
        );
        for (const value of allNumbers(result)) expect(Number.isFinite(value)).toBe(true);
        for (const point of result.points) {
          expect(point.pr).toBeGreaterThan(0);
          expect(point.tr).toBeGreaterThan(0);
        }

        // Base value exactly on the effective start, for both series.
        expect(result.points[0]).toEqual({ date: "2022-01-03", pr: 1000, tr: 1000 });

        // The late listing joins exactly once and is explained.
        const entries = result.warnings.filter((warning) => warning.code === "LATE_ENTRY");
        expect(entries.map((warning) => warning.securityId)).toEqual(["NEW"]);
        expect(entries[0].date! >= "2022-09-15").toBe(true);

        // Contributions add up to the TR level change and weights to 1, every day.
        const { cumulative, weights } = result.contributions!;
        result.points.forEach((point, index) => {
          let contributed = 0;
          let weight = 0;
          for (const id of Object.keys(cumulative)) {
            contributed += cumulative[id][index];
            weight += weights[id][index];
          }
          expectNear(contributed, point.tr - 1000, 1e-8);
          expectNear(weight, 1, 1e-12);
        });
      });
    }
  }

  it("is deterministic and does not mutate its inputs", () => {
    const spec = deepFreeze(indexSpec("2022-01-03", versions("market_cap", "quarterly")));
    const frozen = deepFreeze(universe(42).constituents);
    const first = computeIndexSeries(spec, frozen, { includeContributions: true });
    const second = computeIndexSeries(spec, frozen, { includeContributions: true });

    expect(second).toEqual(first);
  });

  it("the order of the constituents array does not matter", () => {
    const spec = indexSpec("2022-01-03", versions("market_cap", "monthly"));
    const forward = computeIndexSeries(spec, constituents);
    const backward = computeIndexSeries(spec, [...constituents].reverse());

    expect(backward).toEqual(forward);
  });

  it("is invariant to scaling a constituent's prices by a constant", () => {
    // A 1:7.5 "re-denomination" of U3 changes its units, never the index.
    const scaled = constituents.map((item) =>
      item.id === "U3"
        ? {
            ...item,
            prices: item.prices.map((bar) => ({
              date: bar.date,
              close: bar.close * 7.5,
              adjClose: bar.adjClose * 7.5,
            })),
          }
        : item,
    );
    for (const method of ["equal", "custom"] as const) {
      for (const rebalance of FREQUENCIES) {
        const spec = indexSpec("2022-01-03", versions(method, rebalance));
        const base = computeIndexSeries(spec, constituents);
        const other = computeIndexSeries(spec, scaled);
        base.points.forEach((point, index) => {
          expectNear(other.points[index].pr / point.pr, 1, 1e-12);
          expectNear(other.points[index].tr / point.tr, 1, 1e-12);
        });
      }
    }
  });

  it("market-cap weighting is invariant to a split (price ÷ k, shares × k)", () => {
    const split = constituents.map((item) =>
      item.id === "U1"
        ? {
            ...item,
            sharesOutstanding: (item.sharesOutstanding as number) * 4,
            prices: item.prices.map((bar) => ({
              date: bar.date,
              close: bar.close / 4,
              adjClose: bar.adjClose / 4,
            })),
          }
        : item,
    );
    const spec = indexSpec("2022-01-03", versions("market_cap", "quarterly"));
    const base = computeIndexSeries(spec, constituents);
    const other = computeIndexSeries(spec, split);
    base.points.forEach((point, index) => {
      expectNear(other.points[index].pr / point.pr, 1, 1e-12);
      expectNear(other.points[index].tr / point.tr, 1, 1e-12);
    });
  });

  it("price return equals total return when adjClose equals close", () => {
    const flat = universe(42, { dividends: false }).constituents;
    for (const method of METHODS) {
      for (const rebalance of FREQUENCIES) {
        const result = computeIndexSeries(
          indexSpec("2022-01-03", versions(method, rebalance)),
          flat,
        );
        for (const point of result.points) expect(point.tr).toBe(point.pr);
      }
    }
  });

  it("total return is never below price return when dividends are paid", () => {
    const result = computeIndexSeries(
      indexSpec("2022-01-03", [segment(["U1", "U2", "U3"], "equal", "none")]),
      constituents,
    );
    const last = result.points[result.points.length - 1];

    for (const point of result.points) expect(point.tr).toBeGreaterThanOrEqual(point.pr - 1e-9);
    expect(last.tr).toBeGreaterThan(last.pr);
  });

  it("equal weight without rebalancing is the mean of the normalised price paths", () => {
    const clean = universe(11, { gaps: false, late: false }).constituents.filter(
      (item) => item.currency === "USD",
    );
    const result = computeIndexSeries(
      indexSpec("2022-01-03", [
        segment(
          clean.map((item) => item.id),
          "equal",
          "none",
        ),
      ]),
      clean,
    );

    result.points.forEach((point, index) => {
      const meanPr =
        clean.reduce((sum, item) => sum + item.prices[index].close / item.prices[0].close, 0) /
        clean.length;
      const meanTr =
        clean.reduce(
          (sum, item) => sum + item.prices[index].adjClose / item.prices[0].adjClose,
          0,
        ) / clean.length;
      expectNear(point.pr, 1000 * meanPr);
      expectNear(point.tr, 1000 * meanTr);
    });
  });

  it("scales linearly with the base value", () => {
    const segments = versions("custom", "quarterly");
    const thousand = computeIndexSeries(indexSpec("2022-01-03", segments), constituents);
    const hundred = computeIndexSeries(
      indexSpec("2022-01-03", segments, { baseValue: 100 }),
      constituents,
    );

    expect(hundred.points[0]).toEqual({ date: "2022-01-03", pr: 100, tr: 100 });
    thousand.points.forEach((point, index) => {
      expectNear(hundred.points[index].pr * 10, point.pr);
      expectNear(hundred.points[index].tr * 10, point.tr);
    });
  });

  it("chains across a rebalance date: restarting there reproduces the rest of the series", () => {
    for (const method of METHODS) {
      const segments = [segment(ids, method, "quarterly", "2022-01-03", CUSTOM_TARGETS)];
      const full = computeIndexSeries(indexSpec("2022-01-03", segments), constituents);
      const split = "2023-03-31";
      expect(full.events.some((event) => event.type === "rebalance" && event.date === split)).toBe(
        true,
      );
      const at = full.points.findIndex((point) => point.date === split);
      const tail = computeIndexSeries(indexSpec(split, segments), constituents);

      expect(tail.points.length).toBe(full.points.length - at);
      tail.points.forEach((point, index) => {
        const reference = full.points[at + index];
        expect(point.date).toBe(reference.date);
        // Chain: level in the full run = level at the split × growth since the split.
        expectNear((full.points[at].pr * point.pr) / 1000 / reference.pr, 1, 1e-12);
        expectNear((full.points[at].tr * point.tr) / 1000 / reference.tr, 1, 1e-12);
      });
    }
  });

  it("chains at an arbitrary date: holdings are the only state carried forward", () => {
    // Buy and hold has no schedule, so the drifted weights on the split date describe the
    // portfolio completely. Restart there with those weights as custom targets.
    const split = "2023-05-17";
    for (const dividends of [true, false]) {
      const data = universe(42, { dividends }).constituents;
      const buyAndHold = [segment(ids, "equal", "none", "2022-01-03")];
      const full = computeIndexSeries(indexSpec("2022-01-03", buyAndHold), data);
      const head = computeIndexSeries(
        indexSpec("2022-01-03", buyAndHold, { endDate: split }),
        data,
      );
      const at = full.points.findIndex((point) => point.date === split);
      expect(head.points).toEqual(full.points.slice(0, at + 1));

      const tail = computeIndexSeries(
        indexSpec(split, [segment(ids, "custom", "none", split, head.currentWeights)], {
          baseValue: full.points[at].tr,
        }),
        data,
      );
      expect(tail.points.length).toBe(full.points.length - at);
      tail.points.forEach((point, index) => {
        const reference = full.points[at + index];
        // currentWeights are TR weights, so TR chains always; PR chains when there are no
        // dividends (the two portfolios are then identical).
        expectNear(point.tr / reference.tr, 1, 1e-12);
        if (!dividends) expectNear(point.pr / reference.pr, 1, 1e-12);
      });
    }
  });

  it("runs in linear time on a long history", () => {
    const longCalendar = weekdays("2005-01-03", "2024-12-31");
    const random = seededRandom(3);
    const many = Array.from({ length: 50 }, (_, index) =>
      constituent(`S${index}`, bars(longCalendar, randomWalk(random, longCalendar.length, 100))),
    );
    const result = computeIndexSeries(
      indexSpec("2005-01-03", [
        segment(
          many.map((item) => item.id),
          "equal",
          "monthly",
        ),
      ]),
      many,
    );

    expect(result.points.length).toBe(longCalendar.length);
    expect(result.events.filter((event) => event.type === "rebalance")).toHaveLength(239);
  });
});
