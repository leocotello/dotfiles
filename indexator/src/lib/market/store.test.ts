import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { dailyBars, fxRates } from "@/lib/db";
import { createTestDb, type TestDatabase } from "@/lib/db/testing";
import { addDays, isWeekday } from "@/lib/utils/dates";

import { DEMO_PROVIDER_INFO, createDemoProvider } from "./providers/demo";
import { createCachedProvider, refreshMarketData } from "./store";
import { seedSecurities } from "./testing";
import {
  MarketDataError,
  type DailyBar,
  type DateRange,
  type MarketDataProvider,
  type SecurityRef,
} from "./types";

interface FakeRemote extends MarketDataProvider {
  calls: { method: string; symbol: string; range?: DateRange }[];
  latest: string;
  failing: Set<string>;
}

function fakeRemote(): FakeRemote {
  const calls: FakeRemote["calls"] = [];
  const remote: FakeRemote = {
    info: { ...DEMO_PROVIDER_INFO, id: "fake", name: "Fake remote", isDemo: false },
    calls,
    latest: "2026-11-20",
    failing: new Set(),
    async latestTradingDate() {
      return remote.latest;
    },
    async getDailyBars(sec, range) {
      calls.push({ method: "bars", symbol: sec.symbol, range });
      if (remote.failing.has(sec.symbol)) throw new MarketDataError("UNAVAILABLE", "boom");
      const bars: DailyBar[] = [];
      const to = range.to < remote.latest ? range.to : remote.latest;
      for (let date = range.from; date <= to; date = addDays(date, 1)) {
        if (!isWeekday(date)) continue;
        const day = Number(date.slice(8, 10));
        bars.push({ date, close: 100 + day, adjClose: 101 + day, volume: 1000 });
      }
      return bars;
    },
    async getSharesOutstanding(sec) {
      calls.push({ method: "shares", symbol: sec.symbol });
      if (remote.failing.has(sec.symbol)) throw new MarketDataError("UNAVAILABLE", "boom");
      return 1_000_000;
    },
    async getFxSeries(from, to, range) {
      calls.push({ method: "fx", symbol: `${from}/${to}`, range });
      return createDemoProvider({ now: () => new Date("2026-11-21T00:00:00Z") }).getFxSeries(
        from,
        to,
        range,
      );
    },
  };
  return remote;
}

let t: TestDatabase;
let aapl: SecurityRef;
let msft: SecurityRef;

beforeAll(async () => {
  t = await createTestDb();
  const ids = await seedSecurities(t.db, [
    {
      ticker: "AAPL",
      mic: "XNAS",
      name: "Apple",
      sector: "Technology",
      country: "US",
      currency: "USD",
      sizeTier: "mega",
    },
    {
      ticker: "MSFT",
      mic: "XNAS",
      name: "Microsoft",
      sector: "Technology",
      country: "US",
      currency: "USD",
      sizeTier: "mega",
    },
  ]);
  const base = {
    ticker: "",
    mic: "XNAS",
    currency: "USD",
    type: "common",
    sizeTier: "mega",
    sector: "Technology",
    listedSince: null,
  } as const;
  aapl = { ...base, id: ids.get("AAPL.XNAS")!, symbol: "AAPL.XNAS", ticker: "AAPL" };
  msft = { ...base, id: ids.get("MSFT.XNAS")!, symbol: "MSFT.XNAS", ticker: "MSFT" };
});

afterAll(() => t.cleanup());

describe("createCachedProvider", () => {
  it("passes demo providers through untouched", () => {
    const demo = createDemoProvider();
    expect(createCachedProvider(demo, { db: t.db })).toBe(demo);
  });

  it("reads through and fetches only the missing head and tail", async () => {
    const remote = fakeRemote();
    let clock = new Date("2026-11-21T00:00:00Z");
    const cached = createCachedProvider(remote, {
      db: t.db,
      now: () => clock,
      tailRecheckMs: 60_000,
    });

    const first = await cached.getDailyBars(aapl, { from: "2026-11-02", to: "2026-11-13" });
    expect(first.map((bar) => bar.date)).toEqual([
      "2026-11-02",
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
      "2026-11-09",
      "2026-11-10",
      "2026-11-11",
      "2026-11-12",
      "2026-11-13",
    ]);
    expect(remote.calls).toHaveLength(1);

    // Fully cached: no remote call.
    await cached.getDailyBars(aapl, { from: "2026-11-03", to: "2026-11-12" });
    expect(remote.calls).toHaveLength(1);

    // Wider range: one head and one tail fetch, nothing re-fetched in the middle.
    const wider = await cached.getDailyBars(aapl, { from: "2026-10-19", to: "2026-11-30" });
    expect(remote.calls.slice(1).map((call) => call.range)).toEqual([
      { from: "2026-10-19", to: "2026-11-01" },
      { from: "2026-11-14", to: "2026-11-20" },
    ]);
    expect(wider[0].date).toBe("2026-10-19");
    expect(wider[wider.length - 1].date).toBe("2026-11-20");

    // The tail is up to date with the remote's latest date: no refetch.
    await cached.getDailyBars(aapl, { from: "2026-10-19", to: "2026-11-30" });
    expect(remote.calls).toHaveLength(3);

    // A new session appears; the tail is re-checked after the recheck interval only.
    remote.latest = "2026-11-23";
    clock = new Date("2026-11-24T00:00:00Z");
    const next = createCachedProvider(remote, {
      db: t.db,
      now: () => clock,
      tailRecheckMs: 60_000,
    });
    const updated = await next.getDailyBars(aapl, { from: "2026-10-19", to: "2026-11-30" });
    expect(remote.calls[3].range).toEqual({ from: "2026-11-21", to: "2026-11-23" });
    expect(updated[updated.length - 1].date).toBe("2026-11-23");

    const stored = await t.db.select().from(dailyBars);
    expect(stored.every((row) => row.source === "fake")).toBe(true);
    expect(new Set(stored.map((row) => row.date)).size).toBe(stored.length);
  });

  it("serves cached rows when the remote fails, and rethrows when there is nothing cached", async () => {
    const remote = fakeRemote();
    remote.latest = "2026-11-27";
    remote.failing.add("AAPL.XNAS");
    remote.failing.add("MSFT.XNAS");
    const cached = createCachedProvider(remote, {
      db: t.db,
      now: () => new Date("2026-11-28T00:00:00Z"),
    });
    const bars = await cached.getDailyBars(aapl, { from: "2026-11-02", to: "2026-11-27" });
    expect(bars[bars.length - 1].date).toBe("2026-11-23");
    await expect(
      cached.getDailyBars(msft, { from: "2026-11-02", to: "2026-11-27" }),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
    });
  });

  it("caches FX pairs and shares outstanding", async () => {
    const remote = fakeRemote();
    const cached = createCachedProvider(remote, {
      db: t.db,
      now: () => new Date("2026-11-21T00:00:00Z"),
    });
    const range = { from: "2026-11-02", to: "2026-11-20" };
    const a = await cached.getFxSeries("EUR", "USD", range);
    const b = await cached.getFxSeries("EUR", "USD", range);
    expect(b).toEqual(a);
    expect(remote.calls.filter((call) => call.method === "fx")).toHaveLength(1);
    expect((await t.db.select().from(fxRates)).length).toBe(a.length);

    expect(await cached.getSharesOutstanding(msft)).toBe(1_000_000);
    expect(await cached.getSharesOutstanding(msft)).toBe(1_000_000);
    expect(remote.calls.filter((call) => call.method === "shares")).toHaveLength(1);
  });
});

describe("refreshMarketData", () => {
  it("skips the demo provider", async () => {
    const report = await refreshMarketData({
      provider: createDemoProvider(),
      securities: [aapl],
      db: t.db,
    });
    expect(report.skipped).toBe(true);
  });

  it("isolates failures per security", async () => {
    const remote = fakeRemote();
    remote.latest = "2026-11-27";
    remote.failing.add("MSFT.XNAS");
    const report = await refreshMarketData({
      provider: remote,
      securities: [aapl, msft],
      currencies: ["USD", "EUR", "GBP"],
      db: t.db,
      now: () => new Date("2026-11-28T00:00:00Z"),
    });
    expect(report.latestTradingDate).toBe("2026-11-27");
    expect(report.securities.refreshed).toBe(1);
    expect(report.securities.failed).toEqual([
      { key: "MSFT.XNAS", code: "UNAVAILABLE", message: "boom" },
    ]);
    expect(report.fx).toEqual({ refreshed: 2, failed: [] });
    const tail = remote.calls.filter(
      (call) => call.method === "bars" && call.symbol === "AAPL.XNAS",
    );
    expect(tail.at(-1)?.range?.to).toBe("2026-11-27");
  });

  it("rethrows configuration errors", async () => {
    const remote = fakeRemote();
    remote.getDailyBars = async () => {
      throw new MarketDataError("UNAUTHORIZED", "bad key");
    };
    await expect(
      refreshMarketData({ provider: remote, securities: [msft], db: t.db }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
