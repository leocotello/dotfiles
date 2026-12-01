import { describe, expect, it } from "vitest";

import type { IndexCardStats } from "@/lib/indices/types";

import {
  asOfLine,
  foreignCurrency,
  latestAsOf,
  periodReturnLabel,
  rankingCaption,
  sinceLabel,
} from "./as-of";

function stats(asOf: string): IndexCardStats {
  return {
    asOf,
    value: 100,
    change1d: null,
    ret1m: null,
    retYtd: null,
    ret1y: null,
    retAll: null,
    period: "1Y",
    periodReturn: null,
  };
}

const items = [{ stats: stats("2026-11-26") }, { stats: null }, { stats: stats("2026-11-27") }];

describe("as-of context", () => {
  it("takes the latest as-of date and ignores indices without a track record", () => {
    expect(latestAsOf(items)).toBe("2026-11-27");
    expect(latestAsOf([{ stats: null }])).toBeNull();
    expect(asOfLine(items)).toBe("Figures as of Nov 27, 2026");
    expect(asOfLine([])).toBeNull();
  });

  it("states period, as-of date and currency on a ranking", () => {
    expect(rankingCaption("1Y", items)).toBe(
      "1Y total return · as of Nov 27, 2026 · each index in its own currency",
    );
    expect(rankingCaption("ALL", [])).toBe(
      "Total return since each index’s start · each index in its own currency",
    );
    expect(periodReturnLabel("YTD")).toBe("YTD total return");
  });

  it("names the start month and non-base currencies", () => {
    expect(sinceLabel("2020-01-02")).toBe("since Jan 2020");
    expect(sinceLabel(null)).toBeNull();
    expect(foreignCurrency("BRL")).toBe("BRL");
    expect(foreignCurrency("USD")).toBeNull();
  });
});
