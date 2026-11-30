import { describe, expect, it } from "vitest";

import { computeExposure, OTHER_EXPOSURE_KEY, UNKNOWN_EXPOSURE_KEY } from "./exposures";

const weights = { a: 0.4, b: 0.3, c: 0.2, d: 0.1 };
const sectors = { a: "technology", b: "technology", c: "health-care", d: "energy" };
const total = (slices: { weight: number }[]) =>
  slices.reduce((sum, slice) => sum + slice.weight, 0);

describe("computeExposure", () => {
  it("groups weights by attribute, largest first", () => {
    // technology = 0.4 + 0.3 = 0.7, health-care = 0.2, energy = 0.1
    const slices = computeExposure(weights, sectors);

    expect(slices.map((slice) => slice.key)).toEqual(["technology", "health-care", "energy"]);
    expect(slices[0].weight).toBeCloseTo(0.7, 12);
    expect(slices[1].weight).toBeCloseTo(0.2, 12);
    expect(slices[2].weight).toBeCloseTo(0.1, 12);
    expect(slices[0].label).toBe("technology");
    expect(total(slices)).toBeCloseTo(1, 12);
  });

  it("merges the smallest slices into Other, which is always last", () => {
    const slices = computeExposure(weights, sectors, {
      maxSlices: 2,
      otherLabel: "Everything else",
    });

    expect(slices).toHaveLength(2);
    expect(slices[0].key).toBe("technology");
    expect(slices[1]).toMatchObject({ key: OTHER_EXPOSURE_KEY, label: "Everything else" });
    expect(slices[1].weight).toBeCloseTo(0.3, 12);
    expect(total(slices)).toBeCloseTo(1, 12);

    // Other stays last even when it is the largest slice.
    const spread = computeExposure(
      { a: 0.3, b: 0.25, c: 0.25, d: 0.2 },
      { a: "w", b: "x", c: "y", d: "z" },
      { maxSlices: 2 },
    );
    expect(spread.map((slice) => [slice.key, slice.label])).toEqual([
      ["w", "w"],
      [OTHER_EXPOSURE_KEY, "Other"],
    ]);
    expect(spread[1].weight).toBeCloseTo(0.7, 12);
  });

  it("does not merge when the limit is not exceeded", () => {
    expect(computeExposure(weights, sectors, { maxSlices: 3 })).toHaveLength(3);
    expect(computeExposure(weights, sectors, { maxSlices: 10 })).toHaveLength(3);
    expect(computeExposure(weights, sectors, { maxSlices: 0 })).toHaveLength(3);
    const single = computeExposure(weights, sectors, { maxSlices: 1 });
    expect(single).toHaveLength(1);
    expect(single[0].key).toBe(OTHER_EXPOSURE_KEY);
    expect(single[0].weight).toBeCloseTo(1, 12);
  });

  it("labels slices through labelFor, given as an option or as the third argument", () => {
    const names: Record<string, string> = { US: "United States", JP: "Japan" };
    const countries = { a: "US", b: "JP", c: "US", d: "JP" };
    const labelFor = (key: string) => names[key] ?? key;

    const viaOption = computeExposure(weights, countries, { labelFor });
    const viaShorthand = computeExposure(weights, countries, labelFor);
    expect(viaOption).toEqual(viaShorthand);
    expect(viaOption.map((slice) => [slice.key, slice.label])).toEqual([
      ["US", "United States"],
      ["JP", "Japan"],
    ]);
    expect(viaOption[0].weight).toBeCloseTo(0.6, 12);
  });

  it("groups constituents without a value under Unclassified", () => {
    const slices = computeExposure(weights, { a: "technology", b: null, c: "" }, {});

    expect(slices.map((slice) => [slice.key, slice.label])).toEqual([
      [UNKNOWN_EXPOSURE_KEY, "Unclassified"],
      ["technology", "technology"],
    ]);
    expect(slices[0].weight).toBeCloseTo(0.6, 12);
    expect(computeExposure(weights, {}, { unknownLabel: "No sector" })[0].label).toBe("No sector");
  });

  it("accepts a Map or a function as the attribute source", () => {
    const fromMap = computeExposure(weights, new Map(Object.entries(sectors)));
    const fromFunction = computeExposure(weights, (id) => sectors[id as keyof typeof sectors]);
    expect(fromMap).toEqual(computeExposure(weights, sectors));
    expect(fromFunction).toEqual(fromMap);
    // Inherited object properties are not attribute values.
    expect(computeExposure({ toString: 1 }, {})[0].key).toBe(UNKNOWN_EXPOSURE_KEY);
  });

  it("normalises to 1, ignores non-positive weights and orders ties by label", () => {
    const slices = computeExposure(
      { a: 2, b: 2, c: 0, d: -1, e: Number.NaN },
      { a: "zeta", b: "alpha", c: "gamma", d: "delta", e: "eps" },
    );
    expect(slices).toEqual([
      { key: "alpha", label: "alpha", weight: 0.5 },
      { key: "zeta", label: "zeta", weight: 0.5 },
    ]);
    expect(computeExposure({}, sectors)).toEqual([]);
    expect(computeExposure({ a: 0 }, sectors)).toEqual([]);
  });
});
