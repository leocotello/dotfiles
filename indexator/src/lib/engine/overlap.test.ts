import { describe, expect, it } from "vitest";

import { sharedConstituents, weightOverlap } from "./overlap";

describe("weightOverlap", () => {
  const a = { x: 0.5, y: 0.3, z: 0.2 };
  const b = { x: 0.2, y: 0.3, w: 0.5 };

  it("sums the smaller weight of every shared constituent", () => {
    // x: min(0.5, 0.2) = 0.2, y: min(0.3, 0.3) = 0.3, z and w are not shared → 0.5
    expect(weightOverlap(a, b)).toBeCloseTo(0.5, 12);
    expect(weightOverlap(b, a)).toBeCloseTo(0.5, 12);
  });

  it("is 1 for identical weights and 0 for disjoint baskets", () => {
    expect(weightOverlap(a, { ...a })).toBeCloseTo(1, 12);
    expect(weightOverlap(a, { ...a })).toBeLessThanOrEqual(1);
    expect(weightOverlap(a, { q: 1 })).toBe(0);
    expect(weightOverlap(a, {})).toBe(0);
    expect(weightOverlap({}, {})).toBe(0);
  });

  it("compares shares, so unnormalised input gives the same answer", () => {
    expect(weightOverlap({ x: 5, y: 3, z: 2 }, { x: 20, y: 30, w: 50 })).toBeCloseTo(0.5, 12);
  });

  it("ignores zero-weight members (late entrants that are not held yet)", () => {
    expect(weightOverlap({ x: 1, y: 0 }, { y: 1 })).toBe(0);
    expect(sharedConstituents({ x: 1, y: 0 }, { y: 1 })).toEqual([]);
  });
});

describe("sharedConstituents", () => {
  it("lists shared constituents with both weights, largest overlap first", () => {
    const shared = sharedConstituents({ x: 0.5, y: 0.3, z: 0.2 }, { x: 0.2, y: 0.3, w: 0.5 });

    expect(shared.map((item) => item.id)).toEqual(["y", "x"]);
    expect(shared[0].weightA).toBeCloseTo(0.3, 12);
    expect(shared[0].weightB).toBeCloseTo(0.3, 12);
    expect(shared[0].overlap).toBeCloseTo(0.3, 12);
    expect(shared[1].weightA).toBeCloseTo(0.5, 12);
    expect(shared[1].weightB).toBeCloseTo(0.2, 12);
    expect(shared[1].overlap).toBeCloseTo(0.2, 12);
  });

  it("orders ties by id", () => {
    const equal = { b: 0.25, a: 0.25, d: 0.25, c: 0.25 };
    expect(sharedConstituents(equal, equal).map((item) => item.id)).toEqual(["a", "b", "c", "d"]);
  });
});
