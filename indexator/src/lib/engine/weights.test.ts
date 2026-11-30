import { describe, expect, it } from "vitest";

import { seededRandom } from "./test-helpers";
import {
  adjustWeight,
  adjustWeightBps,
  apportion,
  bpsToFraction,
  bpsToPercent,
  equalWeights,
  fractionToBps,
  fractionToPercent,
  marketCapWeights,
  normalizeWeights,
  percentToBps,
  percentToFraction,
  roundWeightsForDisplay,
  roundWeightsToBps,
  validateTargetWeights,
  type WeightMap,
} from "./weights";

const sum = (values: Iterable<number>) => [...values].reduce((acc, value) => acc + value, 0);
const totalBps = (weights: WeightMap) => sum(Object.values(weights).map(fractionToBps));

describe("percent / fraction / basis-point helpers", () => {
  it("converts without floating-point drift", () => {
    // Naively, 0.07 * 100 = 7.000000000000001 and 33.33 / 100 = 0.33329999999999993.
    expect(fractionToPercent(0.07)).toBe(7);
    expect(percentToFraction(33.33)).toBe(0.3333);
    expect(percentToFraction(7)).toBe(0.07);
    expect(fractionToBps(0.3333)).toBe(3333);
    expect(bpsToFraction(3333)).toBe(0.3333);
    expect(percentToBps(12.5)).toBe(1250);
    expect(bpsToPercent(1250)).toBe(12.5);
    expect(fractionToBps(0.29)).toBe(2900);
    expect(percentToBps(0.29 * 100)).toBe(2900);
  });

  it("round-trips every two-decimal percentage exactly", () => {
    for (let bps = 0; bps <= 10_000; bps += 1) {
      expect(fractionToBps(bpsToFraction(bps))).toBe(bps);
      expect(percentToBps(bpsToPercent(bps))).toBe(bps);
      expect(percentToFraction(bpsToPercent(bps))).toBe(bpsToFraction(bps));
    }
  });

  it("treats non-finite input as 0", () => {
    expect(fractionToBps(Number.NaN)).toBe(0);
    expect(percentToBps(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("equalWeights", () => {
  it("gives every id 1/n", () => {
    expect(equalWeights(["a", "b", "c", "d"])).toEqual({ a: 0.25, b: 0.25, c: 0.25, d: 0.25 });
    expect(equalWeights([])).toEqual({});
  });

  it("counts a duplicated id once", () => {
    expect(equalWeights(["a", "b", "a"])).toEqual({ a: 0.5, b: 0.5 });
  });
});

describe("marketCapWeights", () => {
  it("is proportional to market cap", () => {
    // 1000 + 3000 + 6000 = 10000 → 10% / 30% / 60%
    const weights = marketCapWeights({ a: 1000, b: 3000, c: 6000 });
    expect(weights.a).toBeCloseTo(0.1, 12);
    expect(weights.b).toBeCloseTo(0.3, 12);
    expect(weights.c).toBeCloseTo(0.6, 12);
  });

  it("gives an unknown cap an equal-weight share and splits the rest by cap", () => {
    // d is unknown → 1/4. The other 3/4 is split 1000 : 3000 : 6000.
    const weights = marketCapWeights({ a: 1000, b: 3000, c: 6000, d: null });
    expect(weights.d).toBe(0.25);
    expect(weights.a).toBeCloseTo(0.075, 12);
    expect(weights.b).toBeCloseTo(0.225, 12);
    expect(weights.c).toBeCloseTo(0.45, 12);
    expect(sum(Object.values(weights))).toBeCloseTo(1, 12);
  });

  it("falls back to equal weights when no cap is known", () => {
    expect(marketCapWeights({ a: null, b: undefined, c: 0, d: Number.NaN })).toEqual({
      a: 0.25,
      b: 0.25,
      c: 0.25,
      d: 0.25,
    });
    expect(marketCapWeights({})).toEqual({});
  });
});

describe("normalizeWeights", () => {
  it("rescales to a sum of 1 and keeps proportions", () => {
    expect(normalizeWeights({ a: 2, b: 6 })).toEqual({ a: 0.25, b: 0.75 });
  });

  it("zeroes negative and non-finite entries", () => {
    expect(normalizeWeights({ a: 1, b: -3, c: Number.NaN, d: 1 })).toEqual({
      a: 0.5,
      b: 0,
      c: 0,
      d: 0.5,
    });
  });

  it("falls back to equal weights when nothing is positive", () => {
    expect(normalizeWeights({ a: 0, b: 0 })).toEqual({ a: 0.5, b: 0.5 });
  });
});

describe("validateTargetWeights", () => {
  const codes = (issues: { code: string }[]) => issues.map((issue) => issue.code);

  it("accepts valid weights", () => {
    expect(validateTargetWeights({ a: 0.5, b: 0.3, c: 0.2 })).toEqual([]);
    expect(validateTargetWeights(equalWeights(["a", "b", "c"]))).toEqual([]);
    expect(
      validateTargetWeights([
        { id: "a", targetWeight: 0.6 },
        { id: "b", targetWeight: 0.4 },
      ]),
    ).toEqual([]);
    // 49 × (1/49) is 0.9999999999999999 in floating point: inside the tolerance.
    const fortyNine = equalWeights(Array.from({ length: 49 }, (_, index) => `s${index}`));
    expect(validateTargetWeights(fortyNine)).toEqual([]);
  });

  it("requires 2 to 50 constituents by default", () => {
    expect(codes(validateTargetWeights({ a: 1 }))).toEqual(["TOO_FEW"]);
    expect(codes(validateTargetWeights({}))).toEqual(["TOO_FEW"]);
    const fiftyOne = equalWeights(Array.from({ length: 51 }, (_, index) => `s${index}`));
    expect(codes(validateTargetWeights(fiftyOne))).toEqual(["TOO_MANY"]);
    expect(validateTargetWeights(fiftyOne, { maxConstituents: 100 })).toEqual([]);
    expect(validateTargetWeights({ a: 1 }, { minConstituents: 1 })).toEqual([]);
  });

  it("requires the weights to total 100% within 1e-6", () => {
    const issues = validateTargetWeights({ a: 0.5, b: 0.3, c: 0.15 });
    expect(codes(issues)).toEqual(["SUM_NOT_ONE"]);
    expect(issues[0].message).toBe("Weights add up to 95.00% but must total 100%.");
    expect(codes(validateTargetWeights({ a: 0.5, b: 0.500002 }))).toEqual(["SUM_NOT_ONE"]);
    expect(validateTargetWeights({ a: 0.5, b: 0.5000005 })).toEqual([]);
    // A total that rounds to 100.00 is shown with enough decimals to see the problem.
    expect(validateTargetWeights({ a: 0.5, b: 0.50002 })[0].message).toContain("100.0020%");
  });

  it("requires every weight to be a positive number", () => {
    const issues = validateTargetWeights({ a: 1, b: 0, c: -0.1, d: 0.1 });
    expect(issues).toEqual([
      { code: "NOT_POSITIVE", message: "The weight must be above 0%.", id: "b" },
      { code: "NOT_POSITIVE", message: "The weight must be above 0%.", id: "c" },
    ]);
    const missing = validateTargetWeights([
      { id: "a", targetWeight: 1 },
      { id: "b", targetWeight: undefined },
      { id: "c", targetWeight: Number.NaN },
    ]);
    expect(missing.map((issue) => [issue.code, issue.id])).toEqual([
      ["NOT_A_NUMBER", "b"],
      ["NOT_A_NUMBER", "c"],
    ]);
  });

  it("detects a duplicated constituent in list input", () => {
    const issues = validateTargetWeights([
      { id: "a", targetWeight: 0.5 },
      { id: "b", targetWeight: 0.25 },
      { id: "a", targetWeight: 0.25 },
    ]);
    expect(issues.map((issue) => [issue.code, issue.id])).toEqual([["DUPLICATE", "a"]]);
  });
});

describe("largest-remainder rounding", () => {
  it("apportions whole units exactly", () => {
    // 1/3 each of 10000: 3333.33… → floors 3333 ×3 = 9999, one unit left for the first.
    expect(apportion([1, 1, 1], 10_000)).toEqual([3334, 3333, 3333]);
    // 0.5, 0.25, 0.25 → exact, nothing to distribute.
    expect(apportion([2, 1, 1], 100)).toEqual([50, 25, 25]);
    // Classic example: 47 / 16 / 15.8 / 12 / 6.1 / 3.1 → shares of 100 seats.
    // Exact: 47, 16, 15.8, 12, 6.1, 3.1 → floors 47, 16, 15, 12, 6, 3 = 99; the largest
    // remainder (0.8) gets the last unit.
    expect(apportion([47, 16, 15.8, 12, 6.1, 3.1], 100)).toEqual([47, 16, 16, 12, 6, 3]);
    expect(apportion([0, 0], 100)).toEqual([0, 0]);
    expect(apportion([], 100)).toEqual([]);
    expect(apportion([5], 100)).toEqual([100]);
  });

  it("rounds thirds to 33.34 / 33.33 / 33.33", () => {
    const thirds = equalWeights(["a", "b", "c"]);
    expect(roundWeightsForDisplay(thirds)).toEqual({ a: 33.34, b: 33.33, c: 33.33 });
    expect(roundWeightsToBps(thirds)).toEqual({ a: 3334, b: 3333, c: 3333 });
  });

  it("gives the leftover to the largest remainders, ties to the larger weight", () => {
    // 0.125 / 0.125 / 0.75 at one decimal: 12.5 / 12.5 / 75.0 — already exact.
    expect(roundWeightsForDisplay({ a: 0.125, b: 0.125, c: 0.75 }, 1)).toEqual({
      a: 12.5,
      b: 12.5,
      c: 75,
    });
    // At zero decimals: 12.5 / 12.5 / 75 → floors 12 / 12 / 75 = 99; a and b tie on the
    // remainder (0.5) and on the weight, so the earlier one gets the unit.
    expect(roundWeightsForDisplay({ a: 0.125, b: 0.125, c: 0.75 }, 0)).toEqual({
      a: 13,
      b: 12,
      c: 75,
    });
  });

  it("rescales weights that do not sum to 1 and ignores junk", () => {
    expect(roundWeightsForDisplay({ a: 2, b: 2 })).toEqual({ a: 50, b: 50 });
    expect(roundWeightsForDisplay({ a: 1, b: Number.NaN, c: -1 })).toEqual({ a: 100, b: 0, c: 0 });
    expect(roundWeightsForDisplay({ a: 0, b: 0 })).toEqual({ a: 0, b: 0 });
    expect(roundWeightsForDisplay({})).toEqual({});
  });

  it("always sums to exactly 100.00 (fuzz: 1–50 constituents, seeded)", () => {
    const random = seededRandom(20261129);
    for (let run = 0; run < 2000; run += 1) {
      const count = 1 + Math.floor(random() * 50);
      const raw: WeightMap = {};
      for (let i = 0; i < count; i += 1) {
        // A mix of ordinary, tiny and equal weights.
        const kind = random();
        raw[`s${i}`] = kind < 0.1 ? 1e-7 * random() : kind < 0.3 ? 1 : random() ** 3;
      }
      const exact = normalizeWeights(raw);
      const shown = roundWeightsForDisplay(exact);
      const bps = roundWeightsToBps(exact);

      expect(sum(Object.values(bps))).toBe(10_000);
      // The displayed percentages are those basis points: integer-exact once scaled by 100.
      expect(sum(Object.values(shown).map((percent) => Math.round(percent * 100)))).toBe(10_000);
      expect(Math.abs(sum(Object.values(shown)) - 100)).toBeLessThan(1e-9);
      for (const id of Object.keys(exact)) {
        expect(Number.isInteger(bps[id])).toBe(true);
        expect(bps[id]).toBeGreaterThanOrEqual(0);
        expect(shown[id]).toBe(bps[id] / 100);
        // Largest remainder never moves a weight by a full step.
        expect(Math.abs(bps[id] - exact[id] * 10_000)).toBeLessThan(1);
      }
    }
  });
});

describe("adjustWeight", () => {
  it("sets one weight and rescales the others proportionally", () => {
    // a: 50% → 60%. The other 40% is split 30 : 20 → 24% / 16%.
    expect(adjustWeight({ a: 0.5, b: 0.3, c: 0.2 }, "a", 0.6)).toEqual({
      a: 0.6,
      b: 0.24,
      c: 0.16,
    });
  });

  it("never moves a locked weight", () => {
    // b is locked at 30%. a: 50% → 40% leaves 30% for c.
    expect(adjustWeight({ a: 0.5, b: 0.3, c: 0.2 }, "a", 0.4, ["b"])).toEqual({
      a: 0.4,
      b: 0.3,
      c: 0.3,
    });
  });

  it("clamps to what the locks leave available, and to zero", () => {
    expect(adjustWeight({ a: 0.5, b: 0.3, c: 0.2 }, "a", 0.95, ["b"])).toEqual({
      a: 0.7,
      b: 0.3,
      c: 0,
    });
    expect(adjustWeight({ a: 0.5, b: 0.3, c: 0.2 }, "a", -0.2)).toEqual({ a: 0, b: 0.6, c: 0.4 });
    expect(adjustWeight({ a: 0.5, b: 0.3, c: 0.2 }, "a", 5)).toEqual({ a: 1, b: 0, c: 0 });
  });

  it("shares the remainder equally when the other unlocked weights are all zero", () => {
    expect(adjustWeight({ a: 1, b: 0, c: 0 }, "a", 0.4)).toEqual({ a: 0.4, b: 0.3, c: 0.3 });
  });

  it("can only take the remaining value when everything else is locked", () => {
    expect(adjustWeight({ a: 0.5, b: 0.3, c: 0.2 }, "a", 0.1, ["b", "c"])).toEqual({
      a: 0.5,
      b: 0.3,
      c: 0.2,
    });
    expect(adjustWeight({ a: 1 }, "a", 0.4)).toEqual({ a: 1 });
  });

  it("returns the weights unchanged for an unknown or locked id", () => {
    const weights = { a: 0.123456, b: 0.876544 };
    expect(adjustWeight(weights, "zzz", 0.5)).toEqual(weights);
    expect(adjustWeight(weights, "a", 0.5, ["a"])).toEqual(weights);
    expect(adjustWeight(weights, "zzz", 0.5)).not.toBe(weights);
  });

  it("repairs a total that was not 100% without touching locks", () => {
    // Mid-edit state summing to 90%: after one adjustment the total is exactly 100%.
    const result = adjustWeight({ a: 0.5, b: 0.2, c: 0.2 }, "b", 0.25, ["a"]);
    expect(result).toEqual({ a: 0.5, b: 0.25, c: 0.25 });
  });

  it("distributes indivisible basis points with the largest-remainder method", () => {
    // 10000 − 1 = 9999 bp over three equal weights → 3333 each.
    // 10000 − 2 = 9998 bp → 3332.67 each → 3333, 3333, 3332.
    const equal = { a: 0, b: 0.3, c: 0.3, d: 0.3 };
    expect(adjustWeightBps({ a: 0, b: 3000, c: 3000, d: 3000 }, "a", 2)).toEqual({
      a: 2,
      b: 3333,
      c: 3333,
      d: 3332,
    });
    expect(totalBps(adjustWeight(equal, "a", 0.0001))).toBe(10_000);
  });

  it("keeps the total at exactly 100% through any sequence of moves (fuzz with locks)", () => {
    const random = seededRandom(77);
    for (let run = 0; run < 300; run += 1) {
      const count = 2 + Math.floor(random() * 20);
      const ids = Array.from({ length: count }, (_, index) => `s${index}`);
      let weights = equalWeights(ids);
      for (let step = 0; step < 25; step += 1) {
        const target = ids[Math.floor(random() * count)];
        const locked = ids.filter((id) => id !== target && random() < 0.3);
        const before = weights;
        weights = adjustWeight(weights, target, random() * 1.2 - 0.1, locked);

        expect(totalBps(weights)).toBe(10_000);
        expect(Math.abs(sum(Object.values(weights)) - 1)).toBeLessThan(1e-12);
        for (const id of ids) {
          expect(weights[id]).toBeGreaterThanOrEqual(0);
          expect(weights[id]).toBeLessThanOrEqual(1);
        }
        // Locks hold (after the first step every weight is already a whole basis point).
        if (step > 0) for (const id of locked) expect(weights[id]).toBe(before[id]);
      }
    }
  });
});
