import { describe, expect, it } from "vitest";

import { alignExposures, compareHref, parseCompareParams, sharedHoldings } from "./params";

describe("parseCompareParams", () => {
  it("splits, normalises, de-duplicates and caps the slugs", () => {
    expect(parseCompareParams({ i: "AI-Revolution, robotics,ai-revolution,a,b,c" }).slugs).toEqual([
      "ai-revolution",
      "robotics",
      "a",
      "b",
    ]);
    expect(parseCompareParams({ i: ["x", "y,z"] }).slugs).toEqual(["x", "y", "z"]);
    expect(parseCompareParams({ i: "../etc,ok_slug,fine" }).slugs).toEqual(["fine"]);
  });

  it("falls back to 1Y and total return", () => {
    expect(parseCompareParams({})).toEqual({ slugs: [], period: "1Y", returnType: "total" });
    expect(parseCompareParams({ period: "5Y", return: "price" })).toMatchObject({
      period: "5Y",
      returnType: "price",
    });
    expect(parseCompareParams({ period: "2Y", return: "x" })).toMatchObject({
      period: "1Y",
      returnType: "total",
    });
  });
});

describe("compareHref", () => {
  it("keeps only non-default parameters", () => {
    expect(compareHref([])).toBe("/compare");
    expect(compareHref(["a", "b"], { period: "1Y", returnType: "total" })).toBe("/compare?i=a,b");
    expect(compareHref(["a", "b"], { period: "ALL", returnType: "price" })).toBe(
      "/compare?i=a,b&period=ALL&return=price",
    );
  });
});

describe("alignExposures", () => {
  it("lines breakdowns up by key, largest total first, zero where absent", () => {
    const rows = alignExposures([
      {
        slug: "a",
        slices: [
          { key: "tech", label: "Technology", weight: 0.7 },
          { key: "fin", label: "Financials", weight: 0.3 },
        ],
      },
      {
        slug: "b",
        slices: [
          { key: "energy", label: "Energy", weight: 0.6 },
          { key: "tech", label: "Technology", weight: 0.4 },
        ],
      },
    ]);
    expect(rows).toEqual([
      { key: "tech", label: "Technology", weights: [0.7, 0.4] },
      { key: "energy", label: "Energy", weights: [0, 0.6] },
      { key: "fin", label: "Financials", weights: [0.3, 0] },
    ]);
  });
});

describe("sharedHoldings", () => {
  it("lists companies in both, largest common weight first", () => {
    const a = [
      { securityId: "1", symbol: "AAPL.XNAS", name: "Apple", weight: 0.5 },
      { securityId: "2", symbol: "MSFT.XNAS", name: "Microsoft", weight: 0.3 },
      { securityId: "3", symbol: "JPM.XNYS", name: "JPMorgan", weight: 0.2 },
    ];
    const b = [
      { securityId: "2", symbol: "MSFT.XNAS", name: "Microsoft", weight: 0.6 },
      { securityId: "1", symbol: "AAPL.XNAS", name: "Apple", weight: 0.1 },
    ];
    expect(
      sharedHoldings(a, b).map((holding) => [holding.name, holding.weightA, holding.weightB]),
    ).toEqual([
      ["Microsoft", 0.3, 0.6],
      ["Apple", 0.5, 0.1],
    ]);
  });
});
