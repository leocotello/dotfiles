import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestDb, type TestDatabase } from "@/lib/db/testing";

import { getBenchmarkById, listBenchmarks } from "./benchmarks";
import { createDemoProvider } from "./providers/demo";
import {
  getSecuritiesByIds,
  getSecurityBySymbol,
  getSecurityFacets,
  isSelectableForIndex,
  listSecurities,
  toSecurityRef,
} from "./securities";
import { createMarketDataService } from "./service";
import { seedBenchmark, seedSecurities } from "./testing";

let t: TestDatabase;
let ids: Map<string, string>;

beforeAll(async () => {
  t = await createTestDb();
  ids = await seedSecurities(t.db, [
    {
      ticker: "AMD",
      mic: "XNAS",
      name: "Advanced Micro Devices",
      sector: "Technology",
      country: "US",
      currency: "USD",
      sizeTier: "mega",
    },
    {
      ticker: "AMAT",
      mic: "XNAS",
      name: "Applied Materials",
      sector: "Technology",
      country: "US",
      currency: "USD",
      sizeTier: "large",
    },
    {
      ticker: "MU",
      mic: "XNAS",
      name: "Micron Technology",
      sector: "Technology",
      country: "US",
      currency: "USD",
      sizeTier: "large",
    },
    {
      ticker: "GOOGL",
      mic: "XNAS",
      name: "Alphabet",
      sector: "Communication & Media",
      country: "US",
      currency: "USD",
      sizeTier: "mega",
      aliases: ["Google"],
    },
    {
      ticker: "AMZN",
      mic: "XNAS",
      name: "Amazon.com",
      sector: "Consumer Discretionary",
      country: "US",
      currency: "USD",
      sizeTier: "mega",
    },
    {
      ticker: "SHEL",
      mic: "XLON",
      name: "Shell",
      sector: "Energy",
      country: "GB",
      currency: "GBP",
      sizeTier: "mega",
      aliases: ["Royal Dutch Shell"],
    },
    {
      ticker: "MC",
      mic: "XPAR",
      name: "LVMH Moët Hennessy Louis Vuitton",
      sector: "Consumer Discretionary",
      country: "FR",
      currency: "EUR",
      sizeTier: "mega",
      aliases: ["LVMH"],
    },
    {
      ticker: "PETR4",
      mic: "BVMF",
      name: "Petrobras",
      sector: "Energy",
      country: "BR",
      currency: "BRL",
      sizeTier: "large",
    },
    {
      ticker: "OLDCO",
      mic: "XNYS",
      name: "Old Company",
      sector: "Industrials",
      country: "US",
      currency: "USD",
      sizeTier: "small",
      isActive: false,
    },
    {
      ticker: "SPY",
      mic: "ARCX",
      name: "SPDR S&P 500 ETF Trust",
      sector: "Financials",
      country: "US",
      currency: "USD",
      sizeTier: "mega",
      type: "etf",
    },
    {
      ticker: "ISF",
      mic: "XLON",
      name: "iShares Core FTSE 100",
      sector: "Financials",
      country: "GB",
      currency: "GBP",
      sizeTier: "large",
      type: "etf",
    },
  ]);
  await seedBenchmark(t.db, {
    id: "sp500",
    name: "S&P 500",
    securityId: ids.get("SPY.ARCX")!,
    sortOrder: 1,
  });
  await seedBenchmark(t.db, {
    id: "ftse100",
    name: "FTSE 100",
    securityId: ids.get("ISF.XLON")!,
    sortOrder: 2,
  });
});

afterAll(() => t.cleanup());

const symbols = (result: { items: { symbol: string }[] }) =>
  result.items.map((item) => item.symbol);

describe("listSecurities", () => {
  it("ranks exact ticker > ticker prefix > name prefix > alias > substring", async () => {
    expect(symbols(await listSecurities({ q: "am" }, t.db))).toEqual([
      "AMD.XNAS",
      "AMZN.XNAS",
      "AMAT.XNAS",
    ]);
    expect(symbols(await listSecurities({ q: "amd" }, t.db))[0]).toBe("AMD.XNAS");
    expect(symbols(await listSecurities({ q: "mic" }, t.db))).toEqual(["MU.XNAS", "AMD.XNAS"]);
    expect(symbols(await listSecurities({ q: "google" }, t.db))).toEqual(["GOOGL.XNAS"]);
    expect(symbols(await listSecurities({ q: "lvmh" }, t.db))).toEqual(["MC.XPAR"]);
    expect(symbols(await listSecurities({ q: "dutch" }, t.db))).toEqual(["SHEL.XLON"]);
    expect(symbols(await listSecurities({ q: "petr4.bvmf" }, t.db))).toEqual(["PETR4.BVMF"]);
    expect((await listSecurities({ q: "100%" }, t.db)).total).toBe(0);
  });

  it("lists an exchange's securities when the text names it, after text matches", async () => {
    expect(symbols(await listSecurities({ q: "Euronext Paris" }, t.db))).toEqual(["MC.XPAR"]);
    expect(symbols(await listSecurities({ q: "euronext" }, t.db))).toEqual(["MC.XPAR"]);
    expect(symbols(await listSecurities({ q: "London Stock Exchange" }, t.db))).toContain(
      "SHEL.XLON",
    );
    expect((await listSecurities({ q: "stock exchange" }, t.db)).total).toBe(0);
    // A text match still comes first: "dutch" is Shell's alias, not an exchange.
    expect(symbols(await listSecurities({ q: "dutch" }, t.db))).toEqual(["SHEL.XLON"]);
  });

  it("filters by sector, country, exchange, tier and type", async () => {
    expect(symbols(await listSecurities({ sector: "Energy" }, t.db))).toEqual([
      "SHEL.XLON",
      "PETR4.BVMF",
    ]);
    expect(symbols(await listSecurities({ country: ["fr", "BR"] }, t.db))).toEqual([
      "MC.XPAR",
      "PETR4.BVMF",
    ]);
    expect(symbols(await listSecurities({ mic: "XLON" }, t.db))).toEqual(["SHEL.XLON"]);
    expect(symbols(await listSecurities({ mic: "XLON", type: "all" }, t.db))).toEqual([
      "SHEL.XLON",
      "ISF.XLON",
    ]);
    expect(symbols(await listSecurities({ type: "etf" }, t.db))).toEqual(["SPY.ARCX", "ISF.XLON"]);
    expect((await listSecurities({ sizeTier: "large" }, t.db)).total).toBe(3);
    expect(symbols(await listSecurities({ q: "old" }, t.db))).toEqual([]);
    expect(symbols(await listSecurities({ q: "old", includeInactive: true }, t.db))).toEqual([
      "OLDCO.XNYS",
    ]);
  });

  it("paginates with a total", async () => {
    const page = await listSecurities({ limit: 3, offset: 3 }, t.db);
    expect(page.total).toBe(8);
    expect(page.items).toHaveLength(3);
    expect(page.items[0].exchange.code).toBeTruthy();
  });
});

describe("lookups and facets", () => {
  it("finds securities by symbol and ids", async () => {
    const shell = await getSecurityBySymbol("shel.xlon", t.db);
    expect(shell?.company.name).toBe("Shell");
    expect(shell && isSelectableForIndex(shell)).toBe(true);
    expect(await getSecurityBySymbol("NOPE.XNAS", t.db)).toBeNull();
    const spy = await getSecurityBySymbol("SPY.ARCX", t.db);
    expect(spy && isSelectableForIndex(spy)).toBe(false);

    const found = await getSecuritiesByIds(
      [ids.get("MU.XNAS")!, "missing", ids.get("AMD.XNAS")!],
      t.db,
    );
    expect(found.map((item) => item.symbol)).toEqual(["MU.XNAS", "AMD.XNAS"]);
    expect(toSecurityRef(found[0])).toMatchObject({
      symbol: "MU.XNAS",
      sector: "Technology",
      type: "common",
    });
  });

  it("counts active common securities", async () => {
    const facets = await getSecurityFacets(t.db);
    expect(facets.sectors.map((s) => s.value)).toEqual([
      "Technology",
      "Communication & Media",
      "Consumer Discretionary",
      "Energy",
    ]);
    expect(facets.sectors[0].count).toBe(3);
    expect(facets.countries[0]).toEqual({ value: "US", count: 5 });
    expect(facets.exchanges.map((e) => e.value)).toEqual(["XNAS", "XLON", "XPAR", "BVMF"]);
  });

  it("lists benchmarks with their ETF proxies", async () => {
    const list = await listBenchmarks(t.db);
    expect(list.map((b) => [b.id, b.proxy.symbol])).toEqual([
      ["sp500", "SPY.ARCX"],
      ["ftse100", "ISF.XLON"],
    ]);
    expect(await getBenchmarkById("nope", t.db)).toBeNull();
  });
});

describe("MarketDataService (demo)", () => {
  const now = () => new Date("2026-11-29T12:00:00Z");
  const serviceFor = () =>
    createMarketDataService({ provider: createDemoProvider({ now }), db: t.db, now });

  it("exposes provider info and provenance", async () => {
    const service = serviceFor();
    expect(service.info.isDemo).toBe(true);
    expect(await service.latestTradingDate()).toBe("2026-11-27");
    expect(service.provenance("2026-11-27")).toEqual({
      source: "Indexator demo data",
      isDemo: true,
      asOf: "2026-11-27",
      delayMinutes: null,
    });
  });

  it("builds quotes with market cap = shares × price", async () => {
    const svc = serviceFor();
    const items = await getSecuritiesByIds([ids.get("AMD.XNAS")!, ids.get("SHEL.XLON")!], t.db);
    const quotes = await svc.getQuotes(items.map(toSecurityRef));
    const amd = quotes.get(ids.get("AMD.XNAS")!)!;
    expect(amd.asOf).toBe("2026-11-27");
    expect(amd.change).toBeCloseTo(amd.price - amd.previousClose, 10);
    expect(amd.changePct).toBeCloseTo(amd.change / amd.previousClose, 10);
    expect(amd.marketCap).toBeGreaterThan(200e9);
    expect(quotes.get(ids.get("SHEL.XLON")!)?.currency).toBe("GBP");
  });

  it("returns engine-ready constituent series with FX into the index currency", async () => {
    const svc = serviceFor();
    const items = await getSecuritiesByIds([ids.get("AMD.XNAS")!, ids.get("SHEL.XLON")!], t.db);
    const series = await svc.getConstituentSeries(
      items.map(toSecurityRef),
      { from: "2025-01-01", to: "2025-12-31" },
      "USD",
    );
    expect(series.map((s) => s.label)).toEqual(["AMD", "SHEL"]);
    expect(series[0].fx).toBeUndefined();
    expect(series[1].fx![0].date < series[1].prices[0].date).toBe(true);
    expect(series[1].sharesOutstanding).toBeGreaterThan(0);
    expect(series[0].prices[0]).toEqual({
      date: "2025-01-02",
      close: expect.any(Number),
      adjClose: expect.any(Number),
    });
  });

  it("returns benchmark series converted to the requested currency", async () => {
    const svc = serviceFor();
    const range = { from: "2026-01-01", to: "2026-11-30" };
    const usd = await svc.getBenchmarkSeries("ftse100", range);
    const eur = await svc.getBenchmarkSeries("ftse100", range, "EUR");
    expect(usd?.currency).toBe("GBP");
    expect(usd?.proxy.ticker).toBe("ISF");
    expect(eur?.currency).toBe("EUR");
    expect(eur?.points).toHaveLength(usd!.points.length);
    expect(eur!.points[0].tr).not.toBe(usd!.points[0].tr);
    expect(eur?.provenance.asOf).toBe("2026-11-27");
    expect(await svc.getBenchmarkSeries("unknown", range)).toBeNull();
  });

  it("returns intraday points for the demo provider", async () => {
    const svc = serviceFor();
    const [amd] = await getSecuritiesByIds([ids.get("AMD.XNAS")!], t.db);
    const points = await svc.getIntraday(toSecurityRef(amd));
    expect(points?.length).toBe(79);
  });
});
