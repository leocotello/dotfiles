import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestDb, type TestDatabase } from "@/lib/db/testing";

import { buildMarketOverview } from "./overview";
import { createDemoProvider } from "./providers/demo";
import { createMarketDataService } from "./service";
import { seedBenchmark, seedSecurities } from "./testing";

let t: TestDatabase;

const NOW = new Date("2026-11-29T12:00:00Z");
const now = () => NOW;

beforeAll(async () => {
  t = await createTestDb();
  const ids = await seedSecurities(t.db, [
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
      ticker: "EWJ",
      mic: "ARCX",
      name: "iShares MSCI Japan ETF",
      sector: "Financials",
      country: "US",
      currency: "USD",
      sizeTier: "large",
      type: "etf",
    },
  ]);
  await seedBenchmark(t.db, { id: "sp500", name: "S&P 500", securityId: ids.get("SPY.ARCX")!, sortOrder: 1 });
  await seedBenchmark(t.db, { id: "japan", name: "MSCI Japan", securityId: ids.get("EWJ.ARCX")!, sortOrder: 2 });
});

afterAll(async () => {
  await t.cleanup();
});

describe("buildMarketOverview", () => {
  const service = () =>
    createMarketDataService({ provider: createDemoProvider({ now }), db: t.db, now });

  it("returns the requested benchmarks in order with their ETF proxy and latest move", async () => {
    const svc = service();
    const overview = await buildMarketOverview(svc, ["japan", "unknown", "sp500"], { db: t.db, now: NOW });

    expect(overview.items.map((item) => [item.id, item.proxy.ticker])).toEqual([
      ["japan", "EWJ"],
      ["sp500", "SPY"],
    ]);
    expect(overview.asOf).toBe("2026-11-27");
    expect(overview.provenance).toMatchObject({ isDemo: true, asOf: "2026-11-27" });

    const spy = overview.items[1];
    const bars = await svc.getBenchmarkSeries("sp500", { from: "2026-11-01", to: "2026-11-27" });
    const points = bars!.points;
    expect(spy.close).toBe(points[points.length - 1].pr);
    expect(spy.change1d).toBeCloseTo(points[points.length - 1].pr / points[points.length - 2].pr - 1, 12);
    expect(spy.sparkline.length).toBeGreaterThan(55);
    expect(spy.sparkline[spy.sparkline.length - 1]).toBe(spy.close);
  });

  it("counts advancers and decliners as the change is displayed", async () => {
    const overview = await buildMarketOverview(service(), ["sp500", "japan"], { db: t.db, now: NOW });
    expect(overview.up + overview.down + overview.flat).toBe(2);
  });

  it("is empty for no known benchmark", async () => {
    const overview = await buildMarketOverview(service(), ["nope"], { db: t.db, now: NOW });
    expect(overview).toMatchObject({ items: [], asOf: null, up: 0, down: 0, flat: 0 });
  });
});
