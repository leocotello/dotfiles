import { asc, count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { db, indexStats, indexValues, indexVersions, indices } from "@/lib/db";
import { computeIndexSeries, computePerformanceStats, slicePeriod } from "@/lib/engine";
import {
  getMarketData,
  getSecuritiesByIds,
  MARKET_HISTORY_START,
  toSecurityRef,
} from "@/lib/market";

import { listIndexCards } from "./cards";
import {
  buildIndexSpec,
  computeIndex,
  ensureIndexFresh,
  ensureListedIndicesFresh,
  loadIndexVersions,
  previewIndex,
  refreshAllIndices,
  specHashOf,
  versionsInForce,
  type VersionWithConstituents,
} from "./compute";
import { updatePublishedIndex } from "./mutations";
import { getIndexDetail, getIndexSeries } from "./queries";
import { EARLIEST_START_DATE } from "./schemas";
import {
  createDraft,
  createPublished,
  draftInput,
  members,
  seedIndexFixtures,
  unwrap,
  type IndexFixtures,
} from "./testing";

const T0 = new Date("2026-11-20T12:00:00Z");

let f: IndexFixtures;

beforeAll(async () => {
  vi.setSystemTime(T0);
  f = await seedIndexFixtures();
});

afterAll(() => {
  vi.useRealTimers();
});

async function valuesOf(indexId: string) {
  return db
    .select()
    .from(indexValues)
    .where(eq(indexValues.indexId, indexId))
    .orderBy(asc(indexValues.date));
}

async function statsOf(indexId: string) {
  const [row] = await db.select().from(indexStats).where(eq(indexStats.indexId, indexId));
  return row;
}

/**
 * Runs the engine for an index exactly as the service should, without touching the cache.
 * `versionCount` limits the run to the first versions, to see what an index would have been
 * without a later change.
 */
async function engineRun(indexId: string, versionCount?: number) {
  const [index] = await db.select().from(indices).where(eq(indices.id, indexId));
  const versions = (await loadIndexVersions(indexId)).slice(0, versionCount);
  const spec = buildIndexSpec(index, versions);
  const market = getMarketData();
  const latest = await market.latestTradingDate();
  const ids = [...new Set(spec.segments.flatMap((segment) => segment.members.map((m) => m.id)))];
  const items = await getSecuritiesByIds(ids);
  const series = await market.getConstituentSeries(
    items.map(toSecurityRef),
    { from: spec.startDate, to: latest },
    spec.currency,
  );
  return { spec, latest, result: computeIndexSeries({ ...spec, endDate: latest }, series) };
}

describe("specification", () => {
  it("keeps the earliest start date in step with the market history", () => {
    expect(EARLIEST_START_DATE).toBe(MARKET_HISTORY_START);
  });

  it("orders versions by effect and lets a later version replace an overlapping one", () => {
    const version = (n: number, effectiveFrom: string, size = 2) =>
      ({
        id: `v${n}`,
        version: n,
        effectiveFrom,
        weightingMethod: "equal",
        rebalanceFrequency: "none",
        constituents: Array.from({ length: size }, (_, i) => ({
          versionId: `v${n}`,
          securityId: `s${i}`,
          targetWeight: 1 / size,
          position: i,
          rationale: null,
          evidence: null,
        })),
      }) as unknown as VersionWithConstituents;
    const inForce = versionsInForce([
      version(1, "2024-01-02"),
      version(2, "2025-03-03"),
      version(3, "2025-03-03"),
      version(4, "2025-06-02", 0),
    ]);
    expect(inForce.map((entry) => entry.version)).toEqual([1, 3]);

    const index = {
      baseValue: 1000,
      startDate: "2024-01-02",
      currency: "USD",
      status: "draft",
      publishedAt: new Date("2025-01-10T15:00:00Z"),
    } as const;
    const spec = buildIndexSpec(index, [version(1, "2024-01-02")]);
    expect(spec.liveFrom).toBeNull();
    expect(
      buildIndexSpec({ ...index, status: "published" }, [version(1, "2024-01-02")]),
    ).toMatchObject({
      liveFrom: "2025-01-10",
      segments: [{ effectiveFrom: "2024-01-02", method: "equal" }],
    });
    // Publishing changes what is backtest and what is live, so it must invalidate the cache.
    expect(specHashOf(spec, "demo")).not.toBe(
      specHashOf({ ...spec, liveFrom: "2025-01-10" }, "demo"),
    );
    // Reordering members does not.
    const reordered = {
      ...spec,
      segments: [{ ...spec.segments[0], members: [...spec.segments[0].members].reverse() }],
    };
    expect(specHashOf(reordered, "demo")).toBe(specHashOf(spec, "demo"));
  });
});

describe("computeIndex", () => {
  it("writes values and statistics that match the engine run directly", async () => {
    const { id } = await createPublished(f, f.alice, {
      name: "Engine Match",
      weightingMethod: "custom",
      rebalanceFrequency: "monthly",
      constituents: members(
        f,
        ["AAPL.XNAS", "ASML.XAMS", "SHEL.XLON", "PETR4.BVMF"],
        [0.4, 0.3, 0.2, 0.1],
      ),
    });
    const { spec, result } = await engineRun(id);
    expect(result.points.length).toBeGreaterThan(600);
    const total = computePerformanceStats(result.points, {
      returnType: "total",
      liveFrom: spec.liveFrom,
    });
    const price = computePerformanceStats(result.points, {
      returnType: "price",
      liveFrom: spec.liveFrom,
    });

    const values = await valuesOf(id);
    expect(values.map((row) => [row.date, row.pr, row.tr])).toEqual(
      result.points.map((point) => [point.date, point.pr, point.tr]),
    );

    const stats = await statsOf(id);
    expect(stats).toMatchObject({
      asOf: total.asOf,
      value: total.value,
      change1d: total.returns["1D"],
      ret1w: total.returns["1W"],
      ret1m: total.returns["1M"],
      ret3m: total.returns["3M"],
      ret6m: total.returns["6M"],
      retYtd: total.returns.YTD,
      ret1y: total.returns["1Y"],
      ret5y: total.returns["5Y"],
      retAll: total.returns.ALL,
      prRetAll: price.returns.ALL,
      liveReturn: total.liveReturn,
      volatility: total.annualizedVolatility,
      maxDrawdown: total.maxDrawdown,
      effectiveStart: result.effectiveStart,
      constituentsCount: 4,
      isDemo: true,
      dataSource: getMarketData().info.name,
      currentWeights: result.currentWeights,
      warnings: result.warnings,
    });
    expect(stats.asOf).toBe("2026-11-19");
    expect(stats.ret5y).toBeNull();
    expect(stats.retAll).not.toBeNull();
    expect(stats.events.length).toBe(result.events.length);
    expect(stats.events[0]).toMatchObject({ type: "inception", date: result.effectiveStart });

    const lastYear = slicePeriod(result.points, "1Y").map((point) => point.tr);
    expect(stats.sparkline.length).toBe(40);
    expect(stats.sparkline[0]).toBe(lastYear[0]);
    expect(stats.sparkline[39]).toBe(lastYear[lastYear.length - 1]);

    const sum = (slices: { weight: number }[]) =>
      slices.reduce((acc, slice) => acc + slice.weight, 0);
    expect(sum(stats.sectorWeights)).toBeCloseTo(1, 10);
    expect(sum(stats.countryWeights)).toBeCloseTo(1, 10);
    expect(stats.sectorWeights.map((slice) => slice.key).sort()).toEqual(["Energy", "Technology"]);
    expect(stats.countryWeights.find((slice) => slice.key === "NL")?.label).toBe("Netherlands");
  });

  it("flags values before the publish date as backtest and later ones as live", async () => {
    vi.setSystemTime(T0);
    const { id, slug } = await createPublished(f, f.alice, { name: "Backtest Then Live" });
    let values = await valuesOf(id);
    expect(values[values.length - 1].date).toBe("2026-11-19");
    expect(values.every((row) => row.isBacktest)).toBe(true);
    expect((await statsOf(id)).liveReturn).toBeNull();
    expect((await getIndexDetail(slug, null))?.badges).toContain("backtest_only");

    vi.setSystemTime(new Date("2026-11-25T12:00:00Z"));
    expect(await ensureIndexFresh(id)).toMatchObject({ status: "computed", asOf: "2026-11-24" });
    values = await valuesOf(id);
    for (const row of values) expect(row.isBacktest).toBe(row.date < "2026-11-20");
    expect(values.filter((row) => !row.isBacktest).map((row) => row.date)).toEqual([
      "2026-11-20",
      "2026-11-23",
      "2026-11-24",
    ]);
    const stats = await statsOf(id);
    const anchor = values.find((row) => row.date === "2026-11-20");
    expect(stats.liveReturn).toBeCloseTo(stats.value / (anchor?.tr ?? Number.NaN) - 1, 12);

    const series = await getIndexSeries(slug, null, { period: "1M" });
    expect(series).toMatchObject({ liveFrom: "2026-11-20", firstLiveDate: "2026-11-20" });
    const detail = await getIndexDetail(slug, null);
    expect(detail?.performance).toMatchObject({ hasBacktest: true, hasLive: true });
    expect(detail?.badges).not.toContain("backtest_only");
    vi.setSystemTime(T0);
  });

  it("recomputes only when the specification or the trading date changed", async () => {
    vi.setSystemTime(T0);
    const { id } = await createPublished(f, f.alice, { name: "Freshness" });
    const first = await statsOf(id);
    expect(await ensureIndexFresh(id)).toMatchObject({ status: "fresh", asOf: "2026-11-19" });
    expect((await statsOf(id)).computedAt).toEqual(first.computedAt);

    // Saturday and Sunday bring no new trading date.
    vi.setSystemTime(new Date("2026-11-22T09:00:00Z"));
    expect((await ensureIndexFresh(id)).status).toBe("computed");
    expect((await statsOf(id)).asOf).toBe("2026-11-20");
    vi.setSystemTime(new Date("2026-11-23T09:00:00Z"));
    expect((await ensureIndexFresh(id)).status).toBe("fresh");

    vi.setSystemTime(new Date("2026-11-24T09:00:00Z"));
    expect(await ensureIndexFresh(id)).toMatchObject({ status: "computed", asOf: "2026-11-23" });
    expect(await computeIndex(id)).toMatchObject({ status: "computed", asOf: "2026-11-23" });
    expect(await computeIndex("missing-index")).toMatchObject({ status: "missing" });
    vi.setSystemTime(T0);
  });

  it("stays consistent when the same index is recomputed concurrently", async () => {
    vi.setSystemTime(T0);
    const { id, slug } = await createPublished(f, f.alice, { name: "Concurrent" });
    const expected = (await engineRun(id)).result.points;
    const results = await Promise.all([
      computeIndex(id),
      computeIndex(id),
      ensureIndexFresh(id),
      getIndexDetail(slug, { id: f.alice }),
      computeIndex(id),
      getIndexSeries(slug, null, { period: "ALL" }),
    ]);
    expect(results.every((result) => result !== null)).toBe(true);
    const values = await valuesOf(id);
    expect(values.map((row) => [row.date, row.pr, row.tr])).toEqual(
      expected.map((point) => [point.date, point.pr, point.tr]),
    );
    const [{ rows }] = await db
      .select({ rows: count() })
      .from(indexStats)
      .where(eq(indexStats.indexId, id));
    expect(rows).toBe(1);
  });

  it("records that nothing could be computed instead of inventing a series", async () => {
    vi.setSystemTime(T0);
    // Starts today: the latest complete trading date is yesterday.
    const { id, slug } = await createPublished(f, f.alice, {
      name: "Starts Today",
      startDate: "2026-11-20",
    });
    expect(await valuesOf(id)).toEqual([]);
    expect(await statsOf(id)).toMatchObject({ effectiveStart: null, sparkline: [], retAll: null });
    expect(await ensureIndexFresh(id)).toMatchObject({ status: "fresh", asOf: null });

    const [card] = (await listIndexCards({ ids: [id] }, null)).items;
    expect(card).toMatchObject({ stats: null, sparkline: [], effectiveStart: null });
    expect(card.provenance).toMatchObject({ isDemo: true, asOf: null });

    const detail = await getIndexDetail(slug, null);
    expect(detail).toMatchObject({ hasTrackRecord: false, performance: null });
    expect(detail?.trackRecordReason).toMatch(/No verified track record yet/);
    expect(detail?.constituents).toHaveLength(3);
    expect(await getIndexSeries(slug, null)).toMatchObject({
      hasTrackRecord: false,
      points: [],
      periodReturn: null,
    });

    // One trading day later there is a first value, but still no return to show.
    vi.setSystemTime(new Date("2026-11-21T12:00:00Z"));
    expect(await ensureIndexFresh(id)).toMatchObject({ status: "computed", asOf: "2026-11-20" });
    expect(await statsOf(id)).toMatchObject({
      effectiveStart: "2026-11-20",
      value: 1000,
      retAll: null,
    });
    const next = await getIndexDetail(slug, null);
    expect(next?.hasTrackRecord).toBe(false);
    expect(next?.trackRecordReason).toMatch(/second day/);
    vi.setSystemTime(T0);
  });

  it("stores a stale price as a labelled warning and shows it on the index page", async () => {
    vi.setSystemTime(T0);
    const market = getMarketData();
    const jpm = f.sec("JPM.XNYS");
    const original = market.getConstituentSeries.bind(market);
    // JPM stops trading five weeks before the latest date; the engine carries its last price.
    const spy = vi
      .spyOn(market, "getConstituentSeries")
      .mockImplementation(async (...args) =>
        (await original(...args)).map((entry) =>
          entry.id === jpm
            ? { ...entry, prices: entry.prices.filter((bar) => bar.date <= "2026-10-15") }
            : entry,
        ),
      );
    try {
      const { id, slug } = await createPublished(f, f.alice, { name: "Stale Member" });
      const stats = await statsOf(id);
      const stale = stats.warnings.find((warning) => warning.code === "STALE_PRICE");
      expect(stale).toMatchObject({ securityId: jpm });
      expect(stale?.message).toContain("JPMorgan Chase (JPM)");
      expect(stale?.message).not.toContain(jpm);
      expect(stats.asOf).toBe("2026-11-19");

      const detail = await getIndexDetail(slug, null);
      expect(detail?.hasTrackRecord).toBe(true);
      expect(detail?.warnings).toEqual(stats.warnings);
      expect(
        detail?.constituents.find((row) => row.securityId === jpm)?.currentWeight,
      ).toBeGreaterThan(0);
    } finally {
      spy.mockRestore();
    }
  });

  it("values a constituent whose market is closed on the start date at its previous close", async () => {
    vi.setSystemTime(T0);
    const market = getMarketData();
    const asml = f.sec("ASML.XAMS");
    const original = market.getConstituentSeries.bind(market);
    // Amsterdam is closed on the start date (2024-01-02) and the day after; New York is open.
    const closed = new Set(["2024-01-02", "2024-01-03"]);
    const ranges: string[] = [];
    const spy = vi.spyOn(market, "getConstituentSeries").mockImplementation(async (...args) => {
      ranges.push(args[1].from);
      return (await original(...args)).map((entry) =>
        entry.id === asml
          ? { ...entry, prices: entry.prices.filter((bar) => !closed.has(bar.date)) }
          : entry,
      );
    });
    try {
      const { id } = await createPublished(f, f.alice, {
        name: "Holiday Start",
        rebalanceFrequency: "annual",
        constituents: members(f, ["AAPL.XNAS", "ASML.XAMS"]),
      });
      // Prices are requested from before the start date, so there is a close to carry forward.
      expect(ranges.every((from) => from <= "2023-12-23")).toBe(true);
      const stats = await statsOf(id);
      expect(stats.effectiveStart).toBe("2024-01-02");
      expect(stats.warnings.filter((warning) => warning.code === "LATE_ENTRY")).toEqual([]);
      expect(stats.events[0]).toMatchObject({ type: "inception", date: "2024-01-02" });
      expect(stats.events[0].note).toContain("2 constituents");
      expect(stats.currentWeights[asml]).toBeGreaterThan(0);

      // Its holding is in place from the first day: the index moves with ASML on 2024-01-04, the
      // first day Amsterdam trades again, by half of ASML's move since its last close of 2023.
      const values = await valuesOf(id);
      expect(values[0]).toMatchObject({ date: "2024-01-02", pr: 1000, tr: 1000 });
      const [series] = await original(
        (await getSecuritiesByIds([asml])).map(toSecurityRef),
        { from: "2023-12-20", to: "2024-01-04" },
        "USD",
      );
      const priceOn = (date: string) => {
        const bar = series.prices.findLast((point) => point.date <= date);
        const rate = series.fx?.findLast((point) => point.date <= date)?.rate ?? 1;
        if (!bar) throw new Error(`no ASML price on or before ${date}`);
        return bar.close * rate;
      };
      const [apple] = await original(
        (await getSecuritiesByIds([f.sec("AAPL.XNAS")])).map(toSecurityRef),
        { from: "2024-01-02", to: "2024-01-04" },
        "USD",
      );
      const appleMove = apple.prices[2].close / apple.prices[0].close;
      // ASML enters at its 2023-12-29 close in euros converted at the start date's rate.
      const asmlStart =
        series.prices.findLast((point) => point.date <= "2023-12-29")!.close *
        (series.fx?.findLast((point) => point.date <= "2024-01-02")?.rate ?? 1);
      const asmlMove = priceOn("2024-01-04") / asmlStart;
      expect(values[2].date).toBe("2024-01-04");
      expect(values[2].pr).toBeCloseTo(1000 * (0.5 * appleMove + 0.5 * asmlMove), 8);
    } finally {
      spy.mockRestore();
    }
  });

  it("computes drafts on demand and clears the cache of an emptied draft", async () => {
    vi.setSystemTime(T0);
    const draft = await createDraft(f, f.alice, { name: "Draft Cache" });
    expect(await statsOf(draft.id)).toBeUndefined();
    const detail = await getIndexDetail(draft.slug, { id: f.alice });
    expect(detail?.hasTrackRecord).toBe(true);
    expect(detail?.performance?.liveFrom).toBeNull();
    expect((await valuesOf(draft.id)).every((row) => row.isBacktest)).toBe(true);

    const { saveDraft } = await import("./mutations");
    unwrap(await saveDraft(f.alice, { ...draftInput(f, { constituents: [] }), id: draft.id }));
    expect(await ensureIndexFresh(draft.id)).toMatchObject({ status: "no_data" });
    expect(await statsOf(draft.id)).toBeUndefined();
    expect(await valuesOf(draft.id)).toEqual([]);
  });
});

describe("versions", () => {
  it("a composition change leaves every earlier value exactly as it was", async () => {
    vi.setSystemTime(T0);
    const { id, slug } = await createPublished(f, f.alice, {
      name: "Version History",
      rebalanceFrequency: "monthly",
    });
    const before = await valuesOf(id);
    expect(before[before.length - 1].date).toBe("2026-11-19");

    const changed = unwrap(
      await updatePublishedIndex(f.alice, {
        ...draftInput(f, { name: "Version History" }),
        id,
        weightingMethod: "custom",
        rebalanceFrequency: "monthly",
        constituents: members(f, ["AAPL.XNAS", "NVDA.XNAS", "XOM.XNYS"], [0.5, 0.3, 0.2]),
        note: "Swapped two companies and set my own weights.",
      }),
    );
    expect(changed).toMatchObject({
      compositionChanged: true,
      version: 2,
      effectiveFrom: "2026-11-20",
    });
    // Nothing is dated on or after the new version yet: the cached series is unchanged.
    expect(await valuesOf(id)).toEqual(before);

    vi.setSystemTime(new Date("2026-11-27T12:00:00Z"));
    expect((await ensureIndexFresh(id)).status).toBe("computed");
    const after = await valuesOf(id);
    expect(after[after.length - 1].date).toBe("2026-11-26");
    expect(after.length).toBe(before.length + 5);
    expect(after.filter((row) => row.date <= "2026-11-19")).toEqual(before);

    // The new composition really took over: it is in the audit log and in the weights, and the
    // later values differ from what the old composition alone would have produced.
    const stats = await statsOf(id);
    expect(
      stats.events.some((event) => event.type === "reconstitution" && event.date === "2026-11-20"),
    ).toBe(true);
    expect(Object.keys(stats.currentWeights).sort()).toEqual(
      [f.sec("AAPL.XNAS"), f.sec("NVDA.XNAS"), f.sec("XOM.XNYS")].sort(),
    );
    const [versions] = await db
      .select({ rows: count() })
      .from(indexVersions)
      .where(eq(indexVersions.indexId, id));
    expect(versions.rows).toBe(2);
    const oldOnly = (await engineRun(id, 1)).result.points;
    expect(
      oldOnly.slice(0, before.length).map((point) => [point.date, point.pr, point.tr]),
    ).toEqual(before.map((row) => [row.date, row.pr, row.tr]));
    const last = after[after.length - 1];
    expect(oldOnly[oldOnly.length - 1].date).toBe(last.date);
    expect(oldOnly[oldOnly.length - 1].tr).not.toBe(last.tr);

    const detail = await getIndexDetail(slug, null);
    expect(detail?.versions.map((version) => version.version)).toEqual([2, 1]);
    expect(detail?.versions[0]).toMatchObject({
      isCurrent: true,
      isPending: false,
      effectiveFrom: "2026-11-20",
      note: "Swapped two companies and set my own weights.",
      weightingMethod: "custom",
    });
    expect(detail?.versions[0].added.map((ref) => ref.ticker).sort()).toEqual(["NVDA", "XOM"]);
    expect(detail?.versions[0].removed.map((ref) => ref.ticker).sort()).toEqual(["JPM", "MSFT"]);
    vi.setSystemTime(T0);
  });
});

describe("refresh passes", () => {
  it("refreshAllIndices recomputes published indices and reports per status", async () => {
    vi.setSystemTime(new Date("2026-11-27T12:00:00Z"));
    const stale = await refreshAllIndices({ onlyStale: true });
    expect(stale.failed).toEqual([]);
    expect(stale.total).toBeGreaterThan(3);
    expect(stale.computed).toBeGreaterThan(0);
    const again = await refreshAllIndices({ onlyStale: true });
    expect(again).toMatchObject({ computed: 0, failed: [] });
    expect(again.fresh + again.noData).toBe(again.total);
    const forced = await refreshAllIndices();
    expect(forced.computed + forced.noData).toBe(forced.total);
    vi.setSystemTime(T0);
  });

  it("list queries bring every published index to the latest trading date first", async () => {
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    await ensureListedIndicesFresh();
    const rows = await db
      .select({ asOf: indexStats.asOf, status: indices.status })
      .from(indexStats)
      .innerJoin(indices, eq(indices.id, indexStats.indexId));
    const published = rows.filter((row) => row.status === "published");
    expect(published.length).toBeGreaterThan(3);
    expect(new Set(published.map((row) => row.asOf))).toEqual(new Set(["2026-12-01"]));

    const page = await listIndexCards({ sort: "recent" }, null);
    for (const card of page.items) {
      if (card.stats) expect(card.stats.asOf).toBe("2026-12-01");
    }
    vi.setSystemTime(T0);
  });
});

describe("previewIndex", () => {
  const input = (overrides: Record<string, unknown> = {}) => ({
    name: "Preview",
    constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "ASML.XAMS"]),
    weightingMethod: "equal",
    rebalanceFrequency: "quarterly",
    startDate: "2023-01-03",
    currency: "USD",
    ...overrides,
  });

  it("returns series, statistics, exposures and methodology without writing anything", async () => {
    vi.setSystemTime(T0);
    const [before] = await db.select({ rows: count() }).from(indices);
    const { preview } = unwrap(await previewIndex(input()));
    const [after] = await db.select({ rows: count() }).from(indices);
    expect(after.rows).toBe(before.rows);

    expect(preview.hasTrackRecord).toBe(true);
    expect(preview.trackRecordReason).toBeNull();
    expect(preview.points.length).toBeGreaterThan(520);
    expect(preview.points[0]).toMatchObject({ date: "2023-01-03", pr: 1000, tr: 1000 });
    expect(preview.points[preview.points.length - 1].date).toBe("2026-11-19");
    expect(preview.asOf).toBe("2026-11-19");
    expect(preview.stats?.total.returns.ALL).not.toBeNull();
    expect(preview.stats?.total.liveReturn).toBeNull();
    expect(preview.events[0].type).toBe("inception");
    expect(preview.methodology.sections).toHaveLength(10);
    expect(preview.provenance).toMatchObject({ isDemo: true, asOf: "2026-11-19" });
    const weights = preview.constituents.map((row) => row.currentWeight ?? 0);
    expect(weights.reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 10);
    expect(preview.constituents.every((row) => Math.abs(row.targetWeight - 1 / 3) < 1e-12)).toBe(
      true,
    );
    const { sector, country, company } = preview.exposures;
    for (const slices of [sector, country, company]) {
      expect(slices.reduce((sum, slice) => sum + slice.weight, 0)).toBeCloseTo(1, 10);
    }
    expect(preview.exposures.company.map((slice) => slice.label).sort()).toEqual([
      "ASML Holding",
      "Apple",
      "Microsoft",
    ]);
  });

  it("gives the same daily series and period returns as the published index (never thinned)", async () => {
    vi.setSystemTime(T0);
    // 3.9 years of trading days: far more than a chart needs, and every one of them is returned.
    const spec = {
      constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "ASML.XAMS"], [0.5, 0.3, 0.2]),
      weightingMethod: "custom" as const,
      rebalanceFrequency: "quarterly" as const,
      startDate: "2023-01-03",
    };
    const { preview } = unwrap(await previewIndex(input(spec)));
    const published = await createPublished(f, f.alice, { name: "Preview Twin", ...spec });
    await ensureIndexFresh(published.id);
    const stored = await valuesOf(published.id);
    expect(stored.length).toBeGreaterThan(520);

    // Day for day the same levels, so every look-back date a period needs is present.
    expect(preview.points.map((point) => point.date)).toEqual(stored.map((row) => row.date));
    preview.points.forEach((point, i) => {
      expect(point.tr).toBeCloseTo(stored[i].tr, 8);
      expect(point.pr).toBeCloseTo(stored[i].pr, 8);
    });

    // Returns read from the preview's series (what the builder chart does) equal the published ones.
    const fromPreview = computePerformanceStats(preview.points, {
      returnType: "total",
      liveFrom: null,
    }).returns;
    const stats = await statsOf(published.id);
    const publishedReturns = {
      "1W": stats.ret1w,
      "1M": stats.ret1m,
      "3M": stats.ret3m,
      "6M": stats.ret6m,
      YTD: stats.retYtd,
      "1Y": stats.ret1y,
      ALL: stats.retAll,
    };
    for (const [period, value] of Object.entries(publishedReturns)) {
      expect(value, period).not.toBeNull();
      expect(fromPreview[period as keyof typeof publishedReturns], period).toBeCloseTo(
        value ?? Number.NaN,
        10,
      );
    }
    expect(preview.stats?.total.returns).toEqual(fromPreview);
  });

  it("derives market-cap target weights that total 100%", async () => {
    const { preview } = unwrap(await previewIndex(input({ weightingMethod: "market_cap" })));
    const targets = preview.constituents.map((row) => row.targetWeight);
    expect(targets.reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 12);
    expect(new Set(targets.map((weight) => weight.toFixed(6))).size).toBe(3);
  });

  it("reports a late entrant instead of back-filling it", async () => {
    const { preview } = unwrap(
      await previewIndex(input({ constituents: members(f, ["AAPL.XNAS", "NEWCO.XNAS"]) })),
    );
    const late = preview.warnings.find((warning) => warning.code === "LATE_ENTRY");
    expect(late?.securityId).toBe(f.sec("NEWCO.XNAS"));
    expect(preview.hasTrackRecord).toBe(true);

    // Warnings and events name the company; a raw security id never reaches the reader.
    expect(late?.message).toContain("Newly Listed Co (NEWCO)");
    const entry = preview.events.find((event) => event.note?.includes("NEWCO"));
    expect(entry?.note).toContain("Newly Listed Co (NEWCO)");
    const texts = [
      ...preview.warnings.map((warning) => warning.message),
      ...preview.events.map((event) => event.note ?? ""),
    ].join("\n");
    for (const symbol of ["AAPL.XNAS", "NEWCO.XNAS"]) expect(texts).not.toContain(f.sec(symbol));
  });

  it("says why there is no track record when there is not enough data", async () => {
    const single = unwrap(await previewIndex(input({ constituents: members(f, ["AAPL.XNAS"]) })));
    expect(single.preview).toMatchObject({ hasTrackRecord: false, points: [], stats: null });
    expect(single.preview.trackRecordReason).toMatch(/at least 2 companies/);

    const today = unwrap(await previewIndex(input({ startDate: "2026-11-20" })));
    expect(today.preview).toMatchObject({
      hasTrackRecord: false,
      points: [],
      stats: null,
      asOf: null,
    });
    expect(today.preview.trackRecordReason).toMatch(/No verified track record yet/);
    expect(today.preview.constituents.every((row) => row.currentWeight === null)).toBe(true);

    const oneDay = unwrap(
      await previewIndex(
        input({ constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS"]), startDate: "2026-11-19" }),
      ),
    );
    expect(oneDay.preview).toMatchObject({ hasTrackRecord: false, points: [], stats: null });
    expect(oneDay.preview.trackRecordReason).toMatch(/single day/);
  });

  it("rejects invalid input with field errors", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [
        {
          weightingMethod: "custom",
          constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS"], [0.5, 0.4]),
        },
        "weights",
      ],
      [{ constituents: members(f, ["AAPL.XNAS", "SPY.ARCX"]) }, "constituents"],
      [{ constituents: members(f, ["AAPL.XNAS", "GONE.XNYS"]) }, "constituents"],
      [
        { constituents: [{ securityId: "nope" }, { securityId: f.sec("AAPL.XNAS") }] },
        "constituents",
      ],
      [{ constituents: members(f, ["AAPL.XNAS", "AAPL.XNAS"]) }, "constituents"],
      [{ startDate: "2017-12-29" }, "startDate"],
      [{ startDate: "2026-11-25" }, "startDate"],
      [{ rebalanceFrequency: "weekly" }, "rebalanceFrequency"],
      [{ currency: "JPY" }, "currency"],
    ];
    for (const [overrides, field] of cases) {
      const result = await previewIndex(input(overrides));
      expect(result.ok, field).toBe(false);
      if (!result.ok)
        expect(Object.keys(result.fieldErrors ?? {}), JSON.stringify(overrides)).toContain(field);
    }
  });
});
