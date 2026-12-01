import { describe, expect, it } from "vitest";

import { targetExposures } from "./exposures";

const companies = new Map([
  ["nvda", { sector: "Technology", country: "US", countryName: "United States" }],
  ["aapl", { sector: "Technology", country: "US", countryName: "United States" }],
  ["tm", { sector: "Consumer Discretionary", country: "JP", countryName: "Japan" }],
]);

describe("targetExposures", () => {
  it("breaks the target weights down by company, sector and country", () => {
    const result = targetExposures(
      [
        { securityId: "nvda", name: "NVIDIA", targetWeight: 0.4 },
        { securityId: "aapl", name: "Apple", targetWeight: 0.3 },
        { securityId: "tm", name: "Toyota", targetWeight: 0.3 },
      ],
      companies,
    );
    expect(result.company.map((slice) => [slice.label, slice.weight])).toEqual([
      ["NVIDIA", 0.4],
      ["Apple", 0.3],
      ["Toyota", 0.3],
    ]);
    expect(result.sector.map((slice) => [slice.key, slice.weight])).toEqual([
      ["Technology", 0.7],
      ["Consumer Discretionary", 0.3],
    ]);
    expect(result.country.map((slice) => [slice.key, slice.label])).toEqual([
      ["US", "United States"],
      ["JP", "Japan"],
    ]);
    expect(result.country[0].weight).toBeCloseTo(0.7, 12);
  });

  it("counts a member without reference facts as unclassified", () => {
    const result = targetExposures(
      [
        { securityId: "nvda", name: "NVIDIA", targetWeight: 0.5 },
        { securityId: "gone", name: "Gone Inc.", targetWeight: 0.5 },
      ],
      companies,
    );
    expect(result.sector.map((slice) => slice.label)).toContain("Unclassified");
    expect(result.company).toHaveLength(2);
  });
});
