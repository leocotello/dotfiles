import { describe, expect, it } from "vitest";

import { SECTORS } from "@/lib/domain/sectors";
import { isWeekday } from "@/lib/utils/dates";

import type { SecurityRef, SizeTier } from "../types";
import {
  createDemoProvider,
  DEMO_ANCHOR_DATE,
  demoLatestTradingDate,
  isDemoTradingDay,
  SIZE_TIER_BOUNDS_USD,
} from "./demo";

const NOW = new Date("2026-11-29T15:00:00Z");
const provider = createDemoProvider({ now: () => NOW });

function ref(overrides: Partial<SecurityRef> & { symbol: string }): SecurityRef {
  const [ticker, mic] = overrides.symbol.split(".");
  return {
    id: overrides.symbol,
    ticker,
    mic,
    currency: "USD",
    type: "common",
    sizeTier: "large",
    sector: "Technology",
    listedSince: null,
    ...overrides,
  };
}

const AAPL = ref({ symbol: "AAPL.XNAS", sizeTier: "mega" });
const FULL = { from: "2018-01-01", to: "2026-12-31" };

function annualVol(closes: number[]): number {
  const returns = closes.slice(1).map((close, i) => Math.log(close / closes[i]));
  const mean = returns.reduce((sum, r) => sum + r, 0) / returns.length;
  const variance = returns.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (returns.length - 1);
  return Math.sqrt(variance * 252);
}

describe("demo calendar", () => {
  it("trades on weekdays except 1 January and 25 December", () => {
    expect(isDemoTradingDay("2026-11-27")).toBe(true);
    expect(isDemoTradingDay("2026-11-28")).toBe(false);
    expect(isDemoTradingDay("2025-12-25")).toBe(false);
    expect(isDemoTradingDay("2026-01-01")).toBe(false);
    expect(isDemoTradingDay("2025-12-24")).toBe(true);
  });

  it("latest trading date is the last trading day strictly before the UTC date of now", () => {
    expect(demoLatestTradingDate(new Date("2026-11-29T23:00:00Z"))).toBe("2026-11-27");
    expect(demoLatestTradingDate(new Date("2026-11-27T23:59:00Z"))).toBe("2026-11-26");
    expect(demoLatestTradingDate(new Date("2026-12-26T10:00:00Z"))).toBe("2026-12-24");
    expect(demoLatestTradingDate(new Date("2027-01-04T00:00:00Z"))).toBe("2026-12-31");
    expect(DEMO_ANCHOR_DATE).toBe(demoLatestTradingDate(NOW));
  });
});

describe("demo daily bars", () => {
  it("is deterministic and never rewrites earlier values when the range or clock advances", async () => {
    const a = await provider.getDailyBars(AAPL, FULL);
    const b = await createDemoProvider({ now: () => NOW }).getDailyBars(AAPL, FULL);
    expect(b).toEqual(a);

    const later = createDemoProvider({ now: () => new Date("2027-06-30T12:00:00Z") });
    const extended = await later.getDailyBars(AAPL, { from: "2018-01-01", to: "2027-06-30" });
    expect(extended.length).toBeGreaterThan(a.length);
    expect(extended.slice(0, a.length)).toEqual(a);

    const window = await provider.getDailyBars(AAPL, { from: "2021-03-01", to: "2021-03-31" });
    const fromFull = a.filter((bar) => bar.date >= "2021-03-01" && bar.date <= "2021-03-31");
    expect(window).toEqual(fromFull);
  });

  it("returns trading days only, ascending, from 2018-01-02 to the latest trading date", async () => {
    const bars = await provider.getDailyBars(AAPL, FULL);
    expect(bars[0].date).toBe("2018-01-02");
    expect(bars[bars.length - 1].date).toBe("2026-11-27");
    for (let i = 0; i < bars.length; i++) {
      expect(isWeekday(bars[i].date)).toBe(true);
      expect(isDemoTradingDay(bars[i].date)).toBe(true);
      if (i > 0) expect(bars[i].date > bars[i - 1].date).toBe(true);
      expect(bars[i].close).toBeGreaterThan(0);
    }
  });

  it("respects listedSince", async () => {
    const ipo = ref({ symbol: "NEWCO.XNYS", listedSince: "2024-06-12" });
    const bars = await provider.getDailyBars(ipo, FULL);
    expect(bars[0].date).toBe("2024-06-12");
    expect(await provider.getDailyBars(ipo, { from: "2020-01-01", to: "2024-06-11" })).toEqual([]);
  });

  it("reinvests dividends: adjClose/close never decreases and total return ≥ price return", async () => {
    let payers = 0;
    for (const sector of SECTORS) {
      const sec = ref({ symbol: `DIV${sector.length}.XNYS`, sector });
      const bars = await provider.getDailyBars(sec, FULL);
      const ratios = bars.map((bar) => bar.adjClose / bar.close);
      for (let i = 1; i < ratios.length; i++) {
        expect(ratios[i]).toBeGreaterThanOrEqual(ratios[i - 1] * (1 - 1e-12));
      }
      const first = bars[0];
      const last = bars[bars.length - 1];
      expect(last.adjClose / first.adjClose).toBeGreaterThanOrEqual(
        (last.close / first.close) * (1 - 1e-12),
      );
      if (ratios[ratios.length - 1] > ratios[0] * 1.001) payers++;
    }
    expect(payers).toBeGreaterThan(5);
  });

  it("produces plausible volatility and drift across a universe", async () => {
    const tiers: SizeTier[] = ["mega", "large", "mid", "small"];
    const growth: number[] = [];
    for (let i = 0; i < 60; i++) {
      const sec = ref({
        symbol: `S${i}.XNYS`,
        sector: SECTORS[i % SECTORS.length],
        sizeTier: tiers[i % 4],
      });
      const bars = await provider.getDailyBars(sec, FULL);
      const vol = annualVol(bars.map((bar) => bar.close));
      expect(vol).toBeGreaterThan(0.12);
      expect(vol).toBeLessThan(0.62);
      growth.push(Math.log(bars[bars.length - 1].adjClose / bars[0].adjClose));
    }
    const mean = growth.reduce((sum, g) => sum + g, 0) / growth.length;
    expect(mean).toBeGreaterThan(0);
    expect(growth.some((g) => g < 0)).toBe(true);
  });

  it("makes ETFs diversified and low volatility", async () => {
    const spy = ref({ symbol: "SPY.ARCX", type: "etf", sector: "Financials", sizeTier: "mega" });
    const vol = annualVol((await provider.getDailyBars(spy, FULL)).map((bar) => bar.close));
    expect(vol).toBeGreaterThan(0.1);
    expect(vol).toBeLessThan(0.26);
  });

  it("generates 60 securities × 9 years in well under a second", async () => {
    // About 60 ms alone. The bound only has to catch a complexity regression (the series are
    // built once per security, not once per request), so it leaves room for a machine that is
    // busy running the other test files in parallel.
    const secs = Array.from({ length: 60 }, (_, i) =>
      ref({ symbol: `PERF${i}.XLON`, currency: "GBP", sector: SECTORS[i % SECTORS.length] }),
    );
    const started = performance.now();
    await Promise.all(secs.map((sec) => provider.getDailyBars(sec, FULL)));
    expect(performance.now() - started).toBeLessThan(750);
  });
});

describe("demo shares outstanding", () => {
  it("puts the latest market cap inside the size tier", async () => {
    const usdPerUnit = async (currency: string) =>
      (
        await provider.getFxSeries(currency, "USD", {
          from: DEMO_ANCHOR_DATE,
          to: DEMO_ANCHOR_DATE,
        })
      )[0].rate;
    const cases: [string, string, SizeTier][] = [
      ["MEGA.XNAS", "USD", "mega"],
      ["LRG.XLON", "GBP", "large"],
      ["7203.XTKS", "JPY", "large"],
      ["MID.XPAR", "EUR", "mid"],
      ["SML.BVMF", "BRL", "small"],
      ["005930.XKRX", "KRW", "mega"],
    ];
    for (const [symbol, currency, sizeTier] of cases) {
      const sec = ref({ symbol, currency, sizeTier });
      const shares = await provider.getSharesOutstanding(sec);
      const bars = await provider.getDailyBars(sec, { from: "2026-11-01", to: "2026-11-30" });
      const capUsd = shares! * bars[bars.length - 1].close * (await usdPerUnit(currency));
      const [low, high] = SIZE_TIER_BOUNDS_USD[sizeTier];
      expect(capUsd).toBeGreaterThanOrEqual(low);
      expect(capUsd).toBeLessThan(high);
      expect(await provider.getSharesOutstanding(sec)).toBe(shares);
    }
  });
});

describe("demo FX", () => {
  const range = { from: "2018-01-01", to: "2026-11-30" };

  it("is the identity for the same currency", async () => {
    const points = await provider.getFxSeries("EUR", "EUR", range);
    expect(points.length).toBeGreaterThan(2000);
    expect(points.every((point) => point.rate === 1)).toBe(true);
  });

  it("has exact inverses and triangulates through USD", async () => {
    const eurUsd = await provider.getFxSeries("EUR", "USD", range);
    const usdEur = await provider.getFxSeries("USD", "EUR", range);
    const eurJpy = await provider.getFxSeries("EUR", "JPY", range);
    const usdJpy = await provider.getFxSeries("USD", "JPY", range);
    eurUsd.forEach((point, i) => {
      expect(usdEur[i].date).toBe(point.date);
      expect(usdEur[i].rate).toBe(1 / point.rate);
      expect(eurJpy[i].rate).toBeCloseTo(point.rate * usdJpy[i].rate, 8);
    });
  });

  it("stays near realistic levels with low volatility", async () => {
    const usdJpy = await provider.getFxSeries("USD", "JPY", range);
    const last = usdJpy[usdJpy.length - 1];
    expect(last.date).toBe("2026-11-27");
    expect(last.rate).toBeCloseTo(151.5, 6);
    expect(annualVol(usdJpy.map((p) => p.rate))).toBeLessThan(0.15);
    const usdHkd = await provider.getFxSeries("USD", "HKD", range);
    expect(Math.min(...usdHkd.map((p) => p.rate))).toBeGreaterThan(7.5);
    expect(Math.max(...usdHkd.map((p) => p.rate))).toBeLessThan(8.1);
  });

  it("rejects unknown currencies as NOT_FOUND", async () => {
    await expect(provider.getFxSeries("XYZ", "USD", range)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("demo intraday", () => {
  it("starts at the previous close and ends exactly at the latest close", async () => {
    const points = await provider.getIntraday(AAPL);
    const bars = await provider.getDailyBars(AAPL, { from: "2026-11-20", to: "2026-11-30" });
    expect(points.length).toBe(79);
    expect(points[0].price).toBe(bars[bars.length - 2].close);
    expect(points[points.length - 1].price).toBe(bars[bars.length - 1].close);
    expect(points[0].time).toBe("2026-11-27T14:30:00.000Z");
    expect(points[78].time).toBe("2026-11-27T21:00:00.000Z");
    expect(await provider.getIntraday(AAPL)).toEqual(points);
  });

  it("uses the exchange's timezone for the session", async () => {
    const points = await provider.getIntraday(ref({ symbol: "7203.XTKS", currency: "JPY" }));
    expect(points[0].time).toBe("2026-11-27T00:00:00.000Z");
  });
});
