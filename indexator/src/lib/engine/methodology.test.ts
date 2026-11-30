import { describe, expect, it } from "vitest";

import { describeMethodology, type MethodologyInput } from "./methodology";
import { computeIndexSeries } from "./series";
import { bars, constituent, indexSpec } from "./test-helpers";
import type { RebalanceFrequency, WeightingMethod } from "./types";

const base: MethodologyInput = {
  name: "Robots & Chips",
  baseValue: 1000,
  currency: "USD",
  startDate: "2020-01-01",
  effectiveStart: "2020-01-02",
  method: "equal",
  rebalance: "quarterly",
  constituentCount: 12,
  constituentCurrencies: ["USD", "USD", "JPY", "EUR", "JPY"],
  liveFrom: "2026-03-14",
  versionCount: 1,
  defaultReturnType: "total",
};

const SECTION_IDS = [
  "overview",
  "weighting",
  "rebalancing",
  "calculation",
  "returns",
  "currency",
  "corporate_actions",
  "late_entrants",
  "backtest",
  "limitations",
];

function fullText(input: MethodologyInput): string {
  const description = describeMethodology(input);
  return [
    description.summary,
    description.disclaimer,
    ...description.sections.flatMap((section) => [
      section.title,
      ...section.paragraphs,
      ...(section.formulas ?? []),
      ...(section.bullets ?? []),
    ]),
  ].join("\n");
}

const section = (input: MethodologyInput, id: string) =>
  describeMethodology(input).sections.find((item) => item.id === id)!;
const prose = (input: MethodologyInput, id: string) => section(input, id).paragraphs.join(" ");

describe("describeMethodology", () => {
  it("always returns the same ten sections in order", () => {
    const description = describeMethodology(base);
    expect(description.sections.map((item) => item.id)).toEqual(SECTION_IDS);
    for (const item of description.sections) {
      expect(item.title.length).toBeGreaterThan(0);
      expect(item.paragraphs.length).toBeGreaterThan(0);
    }
    expect(description.summary).toBe(
      "Equal-weighted basket of 12 companies in USD, rebalanced quarterly, starting at 1,000.",
    );
  });

  it("says what the index is and is not", () => {
    const description = describeMethodology(base);
    expect(description.disclaimer).toContain("user-created thematic basket");
    expect(description.disclaimer).toContain("not a regulated benchmark");
    expect(description.disclaimer).toContain("investable product");
    expect(description.disclaimer).toContain("investment advice");
    const overview = prose(base, "overview");
    expect(overview).toContain(
      "Robots & Chips is a user-created thematic basket of 12 publicly traded companies",
    );
    expect(overview).toContain("not a regulated benchmark, a fund or an investable product");
    expect(prose({ ...base, name: undefined }, "overview")).toContain(
      "This index is a user-created",
    );
    expect(prose(base, "limitations")).toContain(description.disclaimer);
  });

  it("states the base value and the effective start date", () => {
    expect(prose(base, "overview")).toContain(
      "The index level is set to 1,000 on 2 January 2020, the first trading day on or after the chosen start date (1 January 2020)",
    );
    expect(prose({ ...base, effectiveStart: "2020-01-01" }, "overview")).toContain(
      "The index level is set to 1,000 on 1 January 2020.",
    );
    expect(prose({ ...base, effectiveStart: null, baseValue: 100 }, "overview")).toContain(
      "set to 100 on the first trading day on or after 1 January 2020",
    );
  });

  it("describes each weighting method from the actual parameters", () => {
    expect(prose(base, "weighting")).toContain(
      "every company receives the same weight (1 ÷ 12 = 8.33%) when the index starts and at every rebalance",
    );
    expect(prose({ ...base, rebalance: "none" }, "weighting")).toContain(
      "(1 ÷ 12 = 8.33%) when the index starts.",
    );
    expect(prose({ ...base, method: "custom" }, "weighting")).toContain(
      "the targets add up to 100%",
    );
    const marketCap = prose({ ...base, method: "market_cap" }, "weighting");
    expect(marketCap).toContain(
      "shares outstanding multiplied by its closing price, converted into USD",
    );
    expect(marketCap).toContain("receives an equal share");
    expect(describeMethodology({ ...base, method: "market_cap" }).summary).toContain(
      "Market-cap-weighted",
    );
  });

  it("describes each rebalancing frequency", () => {
    const expected: Record<RebalanceFrequency, string> = {
      none: "The index is never rebalanced.",
      monthly: "last trading day of each calendar month",
      quarterly: "last trading day of each calendar quarter",
      semiannual: "last trading day of each half-year (June and December)",
      annual: "last trading day of each calendar year",
    };
    for (const [rebalance, text] of Object.entries(expected)) {
      expect(
        prose({ ...base, rebalance: rebalance as RebalanceFrequency }, "rebalancing"),
      ).toContain(text);
    }
    expect(prose({ ...base, versionCount: 3 }, "rebalancing")).toContain("has had 3 versions");
    expect(prose(base, "rebalancing")).toContain("values already published are never recalculated");
  });

  it("gives the calculation formulas and the return types", () => {
    expect(section(base, "calculation").formulas).toEqual([
      "units_i = index level × weight_i ÷ price_i (on the start date and at every rebalance or change)",
      "index level_t = Σ units_i × price_i,t (on every other trading day)",
    ]);
    const returns = prose(base, "returns");
    expect(returns).toContain("Price return (PR)");
    expect(returns).toContain("Total return (TR)");
    expect(returns).toContain("show total return unless labelled otherwise");
    expect(prose({ ...base, adjustedPrices: false }, "returns")).toContain(
      "identical to the price return series",
    );
  });

  it("discloses the currency treatment", () => {
    const foreign = prose(base, "currency");
    expect(foreign).toContain("The index is expressed in USD.");
    expect(foreign).toContain("(here: EUR and JPY)");
    expect(foreign).toContain("No currency hedging is applied.");
    expect(section(base, "currency").formulas).toHaveLength(1);

    const domestic = { ...base, constituentCurrencies: ["USD", "usd"] };
    expect(prose(domestic, "currency")).toContain(
      "Every constituent trades in USD, so no currency conversion is applied.",
    );
    expect(section(domestic, "currency").formulas).toBeUndefined();
  });

  it("describes late entrants according to the rebalancing rule", () => {
    expect(prose(base, "late_entrants")).toContain(
      "joins the index at the first scheduled rebalance on or after its first trading day",
    );
    expect(prose({ ...base, rebalance: "none" }, "late_entrants")).toContain(
      "joins the index on the first trading day it has a price",
    );
    expect(prose(base, "late_entrants")).toContain("never given an estimated or back-filled price");
  });

  it("separates backtest from live tracking", () => {
    const published = prose(base, "backtest");
    expect(published).toContain("published on 14 March 2026");
    expect(published).toContain("hypothetical backtest");
    expect(published).toContain("live tracking");
    const draft = prose({ ...base, liveFrom: null }, "backtest");
    expect(draft).toContain("has not been published");
    expect(draft).toContain("no live track record yet");
  });

  it("labels demo data and names the data source", () => {
    const demo = section(
      { ...base, isDemoData: true, dataSource: "Indexator demo data" },
      "limitations",
    );
    expect(demo.bullets![0]).toContain("synthetic demo data");
    expect(demo.bullets![demo.bullets!.length - 1]).toBe("Price data: Indexator demo data.");
    expect(section(base, "limitations").bullets!.join(" ")).not.toContain("demo");
    expect(section(base, "limitations").bullets!.join(" ")).toContain("√252");
    expect(section(base, "limitations").bullets!.join(" ")).toContain("at least 20 daily returns");
  });

  it("cites what actually happened in the computed series", () => {
    // L lists a day late; G has no data; M has no share count; quarterly, market cap.
    const days = ["2024-03-26", "2024-03-27", "2024-03-28", "2024-04-01"];
    const result = computeIndexSeries(
      indexSpec("2024-03-26", [
        {
          effectiveFrom: "2024-03-26",
          method: "market_cap",
          rebalance: "quarterly",
          members: ["A", "M", "L", "G"].map((id) => ({ id })),
        },
      ]),
      [
        constituent("A", bars(days, [100, 110, 110, 121]), { sharesOutstanding: 1e6 }),
        constituent("M", bars(days, [100, 100, 100, 100])),
        constituent("L", bars(days, [null, 50, 55, 55]), { sharesOutstanding: 1e6 }),
      ],
    );
    const input: MethodologyInput = {
      ...base,
      method: "market_cap",
      constituentCount: 4,
      effectiveStart: result.effectiveStart,
      warnings: result.warnings,
    };

    expect(prose(input, "late_entrants")).toContain("In this index this applies to 1 company.");
    expect(prose(input, "late_entrants")).toContain("1 company has no price data at all");
    expect(prose(input, "weighting")).toContain("1 company has no share count available");
    expect(prose({ ...base, warnings: [] }, "late_entrants")).toContain(
      "every company had a price when it was added",
    );
    expect(
      prose(
        {
          ...base,
          warnings: [
            { code: "STALE_PRICE", message: "", securityId: "x" },
            { code: "STALE_PRICE", message: "", securityId: "y" },
            { code: "MISSING_FX", message: "", securityId: "z" },
          ],
        },
        "corporate_actions",
      ),
    ).toContain("2 constituents are currently valued at a carried-forward price");
  });

  it("uses no advice or sales language, and no broken interpolation, for any parameters", () => {
    const methods: WeightingMethod[] = ["equal", "custom", "market_cap"];
    const frequencies: RebalanceFrequency[] = [
      "none",
      "monthly",
      "quarterly",
      "semiannual",
      "annual",
    ];
    const banned =
      /\b(buy|buying|sell|invest in|investing in|undervalued|overvalued|recommend\w*|outperform\w*|guarantee\w*|returns you|should (hold|own)|opportunit\w+)\b/i;
    for (const method of methods) {
      for (const rebalance of frequencies) {
        for (const liveFrom of [null, "2026-03-14"]) {
          for (const constituentCount of [1, 2, 50]) {
            const text = fullText({
              ...base,
              method,
              rebalance,
              liveFrom,
              constituentCount,
              isDemoData: true,
              adjustedPrices: false,
              warnings: [],
            });
            expect(text).not.toMatch(banned);
            expect(text).not.toMatch(/undefined|NaN|null|Infinity|\[object/);
            expect(text).not.toMatch(/ {2}/);
          }
        }
      }
    }
    // Singular / plural agreement.
    expect(describeMethodology({ ...base, constituentCount: 1 }).summary).toContain("1 company in");
  });

  it("only needs the core parameters", () => {
    const minimal = describeMethodology({
      baseValue: 1000,
      currency: "EUR",
      startDate: "2021-06-01",
      method: "custom",
      rebalance: "annual",
      constituentCount: 5,
    });
    expect(minimal.sections.map((item) => item.id)).toEqual(SECTION_IDS);
    expect(minimal.summary).toBe(
      "Custom-weighted basket of 5 companies in EUR, rebalanced once a year, starting at 1,000.",
    );
  });
});
