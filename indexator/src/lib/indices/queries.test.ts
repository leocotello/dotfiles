import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  comments,
  companies,
  db,
  indexFollows,
  indexLikes,
  indexSaves,
  indexStats,
  indexValues,
  indexViews,
  indices,
  securities,
} from "@/lib/db";

import {
  countIndexCards,
  getFollowedIndices,
  getIndexListFacets,
  getFollowedIndicesSummary,
  getProfileFollowedIndices,
  getSavedIndices,
  getSecurityIndexMemberships,
  listIndexCards,
} from "./cards";
import { ensureIndexFresh, refreshAllIndices } from "./compute";
import { updatePublishedIndex } from "./mutations";
import { compareIndices, getIndexCsv, getIndexDetail, getIndexSeries } from "./queries";
import { parseIndexListParams } from "./schemas";
import {
  createDraft,
  createPublished,
  draftInput,
  members,
  seedIndexFixtures,
  unwrap,
  type IndexFixtures,
} from "./testing";
import type { IndexListQuery, Viewer } from "./types";

const T0 = new Date("2026-11-20T12:00:00Z");
const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(T0.getTime() - days * DAY);

let f: IndexFixtures;
/** Slug → id of the five public indices. */
const ids: Record<string, string> = {};

async function names(query: IndexListQuery, viewer: Viewer = null): Promise<string[]> {
  return (await listIndexCards(query, viewer)).items.map((card) => card.slug);
}

beforeAll(async () => {
  vi.setSystemTime(T0);
  f = await seedIndexFixtures();
  await db
    .update(companies)
    .set({ industry: "Semiconductors" })
    .where(
      inArray(
        companies.id,
        db
          .select({ id: securities.companyId })
          .from(securities)
          .where(inArray(securities.symbol, ["NVDA.XNAS", "ASML.XAMS"])),
      ),
    );

  const specs = [
    {
      slug: "us-tech",
      owner: f.alice,
      publishedDaysAgo: 40,
      draft: {
        name: "US Tech Leaders",
        tagline: "The largest American technology companies.",
        category: "technology" as const,
        tags: ["megacap"],
        constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "NVDA.XNAS"]),
        startDate: "2024-01-02",
      },
    },
    {
      slug: "global-energy",
      owner: f.bob,
      publishedDaysAgo: 10,
      draft: {
        name: "Global Energy",
        tagline: "Oil majors on three continents.",
        category: "energy" as const,
        constituents: members(f, ["XOM.XNYS", "SHEL.XLON", "PETR4.BVMF"]),
        startDate: "2023-01-03",
      },
    },
    {
      slug: "brazil-duo",
      owner: f.carol,
      publishedDaysAgo: 3,
      draft: {
        name: "Brazil Duo",
        tagline: "Two São Paulo heavyweights.",
        category: "geography" as const,
        currency: "BRL" as const,
        constituents: members(f, ["PETR4.BVMF", "ITUB4.BVMF"]),
        startDate: "2026-06-01",
      },
    },
    {
      slug: "broad-five",
      owner: f.alice,
      publishedDaysAgo: 20,
      draft: {
        name: "Broad Five",
        tagline: "Banks, tech and oil in one basket.",
        category: "finance" as const,
        weightingMethod: "custom" as const,
        constituents: members(
          f,
          ["JPM.XNYS", "ITUB4.BVMF", "AAPL.XNAS", "MSFT.XNAS", "XOM.XNYS"],
          [0.3, 0.1, 0.25, 0.25, 0.1],
        ),
        startDate: "2021-01-04",
      },
    },
    {
      slug: "europe-pair",
      owner: f.bob,
      publishedDaysAgo: 1,
      draft: {
        name: "Europe Pair",
        tagline: "A chip-equipment maker and an oil major.",
        category: "geography" as const,
        currency: "EUR" as const,
        constituents: members(f, ["ASML.XAMS", "SHEL.XLON"]),
        startDate: "2024-06-03",
      },
    },
  ];
  for (const spec of specs) {
    const { id } = await createPublished(f, spec.owner, spec.draft, { slug: spec.slug });
    ids[spec.slug] = id;
    await db
      .update(indices)
      .set({ publishedAt: daysAgo(spec.publishedDaysAgo) })
      .where(eq(indices.id, id));
  }
  await db.update(indices).set({ isEditorPick: true }).where(eq(indices.id, ids["broad-five"]));
  await db.update(indices).set({ isExample: true }).where(eq(indices.id, ids["europe-pair"]));
  await createPublished(
    f,
    f.alice,
    { name: "Alice Secret" },
    { visibility: "private", slug: "alice-secret" },
  );
  await createDraft(f, f.alice, { name: "Alice Draft" });
  // The publish dates were moved, which moves the backtest / live boundary of every index.
  await refreshAllIndices();

  const old = daysAgo(30);
  const recent = daysAgo(2);
  await db.insert(indexFollows).values([
    { userId: f.alice, indexId: ids["us-tech"], createdAt: old },
    { userId: f.bob, indexId: ids["us-tech"], createdAt: old },
    { userId: f.carol, indexId: ids["us-tech"], createdAt: old },
    { userId: f.bob, indexId: ids["global-energy"], createdAt: recent },
    { userId: f.carol, indexId: ids["global-energy"], createdAt: daysAgo(1) },
    { userId: f.bob, indexId: ids["broad-five"], createdAt: daysAgo(35) },
  ]);
  await db.insert(indexLikes).values([
    { userId: f.carol, indexId: ids["broad-five"], createdAt: recent },
    { userId: f.alice, indexId: ids["europe-pair"], createdAt: old },
  ]);
  await db.insert(indexSaves).values([
    { userId: f.alice, indexId: ids["broad-five"], createdAt: recent },
    { userId: f.alice, indexId: ids["global-energy"], createdAt: daysAgo(1) },
  ]);
  await db.insert(comments).values([
    { userId: f.bob, indexId: ids["broad-five"], body: "Interesting mix.", createdAt: recent },
    {
      userId: f.bob,
      indexId: ids["us-tech"],
      body: "Removed.",
      createdAt: recent,
      deletedAt: recent,
    },
  ]);
  await db.insert(indexViews).values([
    { indexId: ids["brazil-duo"], day: "2026-11-19", count: 50 },
    { indexId: ids["europe-pair"], day: "2026-10-31", count: 100 },
  ]);
});

afterAll(() => {
  vi.useRealTimers();
});

describe("listIndexCards sorts", () => {
  it("recent: newest publication first", async () => {
    expect(await names({ sort: "recent" })).toEqual([
      "europe-pair",
      "brazil-duo",
      "global-energy",
      "broad-five",
      "us-tech",
    ]);
  });

  it("mostFollowed: follower count, then likes, then recency", async () => {
    expect(await names({ sort: "mostFollowed" })).toEqual([
      "us-tech",
      "global-energy",
      "broad-five",
      "europe-pair",
      "brazil-duo",
    ]);
  });

  it("trending: activity of the last seven days only", async () => {
    // brazil-duo: 50 views. global-energy: 2 new follows = 8. broad-five: like + comment + save = 8,
    // fewer followers. us-tech's follows and europe-pair's views are older than a week; a deleted
    // comment does not count.
    expect(await names({ sort: "trending" })).toEqual([
      "brazil-duo",
      "global-energy",
      "broad-five",
      "us-tech",
      "europe-pair",
    ]);
    expect(await names({})).toEqual(await names({ sort: "trending" }));
  });

  it("performance: best first for the chosen period; too little history is not ranked", async () => {
    const stats = await db
      .select()
      .from(indexStats)
      .where(inArray(indexStats.indexId, Object.values(ids)));
    const slugOf = (indexId: string) =>
      Object.keys(ids).find((slug) => ids[slug] === indexId) ?? "";
    const columns = {
      "1D": "change1d",
      "1W": "ret1w",
      "1M": "ret1m",
      "3M": "ret3m",
      YTD: "retYtd",
      "1Y": "ret1y",
      ALL: "retAll",
    } as const;
    for (const [period, column] of Object.entries(columns) as [
      keyof typeof columns,
      (typeof columns)[keyof typeof columns],
    ][]) {
      const expected = [...stats]
        .filter((row) => row[column] !== null)
        .sort((a, b) => (b[column] ?? 0) - (a[column] ?? 0))
        .map((row) => slugOf(row.indexId));
      const page = await listIndexCards({ sort: "performance", period }, null);
      expect(
        page.items.map((card) => card.slug),
        period,
      ).toEqual(expected);
      for (const card of page.items) {
        const row = stats.find((entry) => entry.indexId === card.id);
        expect(card.stats, period).toMatchObject({ period, periodReturn: row?.[column] ?? null });
      }
    }
    // brazil-duo started in June 2026: it has no 1Y or YTD figure, so neither ranking lists it
    // (nor counts it), while shorter periods and "since start" do. Its start date stays on the card.
    const brazil = stats.find((row) => row.indexId === ids["brazil-duo"]);
    expect(brazil).toMatchObject({ ret1y: null, retYtd: null, effectiveStart: "2026-06-01" });
    expect(brazil?.ret3m).not.toBeNull();
    for (const period of ["1Y", "YTD"] as const) {
      expect(await names({ sort: "performance", period }), period).not.toContain("brazil-duo");
      expect(await countIndexCards({ sort: "performance", period }, null), period).toBe(
        stats.length - 1,
      );
    }
    for (const period of ["3M", "ALL"] as const) {
      const page = await listIndexCards({ sort: "performance", period }, null);
      const card = page.items.find((item) => item.slug === "brazil-duo");
      expect(card?.effectiveStart, period).toBe("2026-06-01");
      expect(await countIndexCards({ sort: "performance", period }, null), period).toBe(
        stats.length,
      );
    }
    // Other sorts are unaffected: the card is listed, with an empty figure for the period.
    const trending = await listIndexCards({ sort: "mostFollowed", period: "1Y" }, null);
    expect(trending.items.find((item) => item.slug === "brazil-duo")?.stats).toMatchObject({
      period: "1Y",
      periodReturn: null,
    });
  });

  it("relevance: name matches first when searching", async () => {
    expect(await names({ q: "energy" })).toEqual(["global-energy"]);
    expect(await names({ q: "GLOBAL  energy" })).toEqual(["global-energy"]);
    expect((await names({ q: "bob" })).sort()).toEqual(["europe-pair", "global-energy"]);
    expect(await names({ q: "megacap" })).toEqual(["us-tech"]);
    expect(await names({ q: "geography" })).toEqual(["europe-pair", "brazil-duo"]);
    // "tech" starts a word of "US Tech Leaders" and only appears inside the tagline of broad-five.
    expect(await names({ q: "tech" })).toEqual(["us-tech", "broad-five"]);
    expect(await names({ q: "100%_" })).toEqual([]);
  });
});

describe("listIndexCards filters", () => {
  const sorted = async (query: IndexListQuery, viewer: Viewer = null) =>
    (await names(query, viewer)).sort();

  it("filters by category", async () => {
    expect(await sorted({ category: "energy" })).toEqual(["global-energy"]);
    expect(await sorted({ category: ["energy", "finance"] })).toEqual([
      "broad-five",
      "global-energy",
    ]);
    expect(await sorted({ category: "defense" })).toEqual([]);
  });

  it("filters by the country, market, sector and industry of a constituent", async () => {
    expect(await sorted({ country: "br" })).toEqual(["brazil-duo", "broad-five", "global-energy"]);
    expect(await sorted({ country: ["NL"] })).toEqual(["europe-pair"]);
    expect(await sorted({ market: "XLON" })).toEqual(["europe-pair", "global-energy"]);
    expect(await sorted({ market: ["BVMF", "XAMS"] })).toEqual([
      "brazil-duo",
      "broad-five",
      "europe-pair",
      "global-energy",
    ]);
    expect(await sorted({ sector: "Financials" })).toEqual(["brazil-duo", "broad-five"]);
    expect(await sorted({ industry: "Semiconductors" })).toEqual(["europe-pair", "us-tech"]);
    // Combined filters must be met by one and the same company: a US bank, a Brazilian oil company.
    expect(await sorted({ sector: "Financials", country: "US" })).toEqual(["broad-five"]);
    expect(await sorted({ sector: "Energy", country: "BR" })).toEqual([
      "brazil-duo",
      "global-energy",
    ]);
    expect(await sorted({ sector: "Technology", market: "BVMF" })).toEqual([]);
  });

  it("filters by number of constituents, age, owner, ids and flags", async () => {
    expect(await sorted({ minConstituents: 5 })).toEqual(["broad-five"]);
    expect(await sorted({ maxConstituents: 2 })).toEqual(["brazil-duo", "europe-pair"]);
    expect(await sorted({ minConstituents: 3, maxConstituents: 3 })).toEqual([
      "global-energy",
      "us-tech",
    ]);
    expect(await sorted({ createdWithinDays: 5 })).toEqual(["brazil-duo", "europe-pair"]);
    expect(await sorted({ createdWithinDays: 15 })).toEqual([
      "brazil-duo",
      "europe-pair",
      "global-energy",
    ]);
    expect(await sorted({ ownerId: f.bob })).toEqual(["europe-pair", "global-energy"]);
    expect(await sorted({ ids: [ids["us-tech"], ids["brazil-duo"], "unknown"] })).toEqual([
      "brazil-duo",
      "us-tech",
    ]);
    expect(await sorted({ ids: [] })).toEqual([]);
    expect(await sorted({ excludeIds: [ids["us-tech"], ids["brazil-duo"]] })).toEqual([
      "broad-five",
      "europe-pair",
      "global-energy",
    ]);
    expect(await sorted({ isEditorPick: true })).toEqual(["broad-five"]);
    expect(await sorted({ isExample: true })).toEqual(["europe-pair"]);
    expect(await sorted({ isExample: false, ownerId: f.bob })).toEqual(["global-energy"]);
  });

  it("only widens to the viewer's own private indices and drafts on request", async () => {
    const alice = { id: f.alice };
    expect(await sorted({ ownerId: f.alice }, alice)).toEqual(["broad-five", "us-tech"]);
    expect(await sorted({ ownerId: f.alice, scope: "visible" }, alice)).toEqual([
      "alice-draft",
      "alice-secret",
      "broad-five",
      "us-tech",
    ]);
    expect(await sorted({ ownerId: f.alice, scope: "visible" }, { id: f.bob })).toEqual([
      "broad-five",
      "us-tech",
    ]);
    expect(await sorted({ ownerId: f.alice, scope: "visible" }, null)).toEqual([
      "broad-five",
      "us-tech",
    ]);
  });

  it("pages through results without gaps or repeats", async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = await listIndexCards({ sort: "recent", limit: 2, cursor }, null);
      expect(page.items.length).toBeLessThanOrEqual(2);
      seen.push(...page.items.map((card) => card.slug));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor && pages < 10);
    expect(pages).toBe(3);
    expect(seen).toEqual(await names({ sort: "recent" }));
    expect((await listIndexCards({ limit: 5 }, null)).nextCursor).toBeNull();
    expect((await listIndexCards({ limit: 1000, cursor: "garbage" }, null)).items).toHaveLength(5);
  });

  it("parses URL search params leniently", () => {
    expect(
      parseIndexListParams({
        category: ["energy", "nonsense"],
        country: "br,US",
        market: "xlon",
        sector: "Financials",
        min: "3",
        max: "x",
        days: "30",
        q: "  oil  ",
        picks: "1",
        examples: "0",
        sort: "performance",
        period: "YTD",
        cursor: "abc",
        unknown: "ignored",
      }),
    ).toEqual({
      category: ["energy"],
      country: ["BR", "US"],
      market: ["XLON"],
      sector: ["Financials"],
      minConstituents: 3,
      createdWithinDays: 30,
      q: "oil",
      isEditorPick: true,
      sort: "performance",
      period: "YTD",
      cursor: "abc",
    });
    expect(parseIndexListParams({ sort: "random", period: "2W", min: "-1" })).toEqual({});
  });
});

describe("countIndexCards and getIndexListFacets", () => {
  const all = async (query: IndexListQuery, viewer: Viewer = null) =>
    (await listIndexCards({ ...query, limit: 60 }, viewer)).items.length;

  it("counts what the list would show across pages", async () => {
    const queries: IndexListQuery[] = [
      {},
      { category: "geography" },
      { country: "BR", maxConstituents: 3 },
      { sector: "Energy", country: "BR" },
      { createdWithinDays: 15 },
      { q: "oil" },
      { category: "defense" },
    ];
    for (const query of queries) {
      expect(await countIndexCards(query, null), JSON.stringify(query)).toBe(await all(query));
    }
    expect(await countIndexCards({}, null)).toBe(5);
    expect(await countIndexCards({ limit: 1, cursor: "x", sort: "recent" }, null)).toBe(5);
    // Private indices and drafts only for their owner, and only with scope "visible".
    expect(await countIndexCards({ scope: "visible" }, { id: f.alice })).toBe(7);
    expect(await countIndexCards({ scope: "visible" }, { id: f.bob })).toBe(5);
    expect(await countIndexCards({ scope: "visible" }, null)).toBe(5);
  });

  it("lists the constituent attributes of public indices with index counts", async () => {
    const facets = await getIndexListFacets();
    expect(facets.countries.find((c) => c.value === "BR")?.count).toBe(3);
    expect(facets.countries.find((c) => c.value === "NL")?.count).toBe(1);
    expect(facets.markets.find((m) => m.value === "XLON")?.count).toBe(2);
    expect(facets.industries).toContainEqual({ value: "Semiconductors", count: 2 });
    for (const { value, count } of facets.countries)
      expect(count).toBe(await all({ country: value }));
    for (const { value, count } of facets.markets) expect(count).toBe(await all({ market: value }));
    for (const { value, count } of facets.sectors) expect(count).toBe(await all({ sector: value }));
    for (const { value, count } of facets.industries) {
      expect(count).toBe(await all({ industry: value }));
    }
    const counts = facets.countries.map((c) => c.count);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
  });
});

describe("cards", () => {
  it("carry creator, figures, provenance and the viewer's own state", async () => {
    const [card] = (
      await listIndexCards({ ids: [ids["broad-five"]], period: "3M" }, { id: f.alice })
    ).items;
    const [stats] = await db.select().from(indexStats).where(eq(indexStats.indexId, card.id));
    expect(card).toMatchObject({
      slug: "broad-five",
      name: "Broad Five",
      tagline: "Banks, tech and oil in one basket.",
      category: "finance",
      currency: "USD",
      creator: {
        id: f.alice,
        username: "alice",
        displayName: "Alice",
        isEditorial: false,
        isSample: false,
      },
      constituentsCount: 5,
      followersCount: 1,
      likesCount: 1,
      isExample: false,
      isEditorPick: true,
      visibility: "public",
      status: "published",
      publishedAt: daysAgo(20),
      liveFrom: "2026-10-31",
      effectiveStart: "2021-01-04",
      stats: {
        asOf: "2026-11-19",
        value: stats.value,
        change1d: stats.change1d,
        ret1m: stats.ret1m,
        retYtd: stats.retYtd,
        ret1y: stats.ret1y,
        retAll: stats.retAll,
        period: "3M",
        periodReturn: stats.ret3m,
      },
      provenance: { isDemo: true, asOf: "2026-11-19", source: stats.dataSource },
      viewer: { isOwner: true, following: false, saved: true, liked: false },
    });
    expect(card.sparkline).toEqual(stats.sparkline);
    expect(card.sparkline.length).toBe(40);

    const asCarol = (await listIndexCards({ ids: [card.id] }, { id: f.carol })).items[0];
    expect(asCarol.viewer).toEqual({ isOwner: false, following: false, saved: false, liked: true });
    const asBob = (await listIndexCards({ ids: [card.id] }, { id: f.bob })).items[0];
    expect(asBob.viewer).toEqual({ isOwner: false, following: true, saved: false, liked: false });
    const asGuest = (await listIndexCards({ ids: [card.id] }, null)).items[0];
    expect(asGuest.viewer).toEqual({
      isOwner: false,
      following: false,
      saved: false,
      liked: false,
    });
  });

  it("list the user's followed and saved indices, most recent first", async () => {
    expect((await getFollowedIndices(f.bob)).items.map((card) => card.slug)).toEqual([
      "global-energy",
      "us-tech",
      "broad-five",
    ]);
    expect((await getFollowedIndices(f.bob, { limit: 1 })).nextCursor).not.toBeNull();
    expect((await getProfileFollowedIndices(f.carol, null)).items.map((card) => card.slug)).toEqual(
      ["global-energy", "us-tech"],
    );
    expect((await getSavedIndices(f.alice)).items.map((card) => card.slug)).toEqual([
      "global-energy",
      "broad-five",
    ]);
    expect((await getSavedIndices(f.bob)).items).toEqual([]);
  });

  it("summarise followed indices as an average of index returns, not a portfolio", async () => {
    const followed = ["global-energy", "us-tech", "broad-five"].map((slug) => ids[slug]);
    const stats = await db.select().from(indexStats).where(inArray(indexStats.indexId, followed));
    const mean = (values: (number | null)[]) => {
      const known = values.filter((value): value is number => value !== null);
      return known.reduce((sum, value) => sum + value, 0) / known.length;
    };
    const summary = await getFollowedIndicesSummary(f.bob);
    expect(summary).toMatchObject({ count: 3, withTrackRecord: 3, asOf: "2026-11-19" });
    expect(summary.average.change1d).toBeCloseTo(mean(stats.map((row) => row.change1d)), 12);
    expect(summary.average.ret1m).toBeCloseTo(mean(stats.map((row) => row.ret1m)), 12);
    expect(summary.average.ret1y).toBeCloseTo(mean(stats.map((row) => row.ret1y)), 12);
    expect(summary.average.retAll).toBeCloseTo(mean(stats.map((row) => row.retAll)), 12);
    expect(summary.sampleSize).toMatchObject({ change1d: 3, ret1y: 3, retAll: 3 });
    expect(summary.advancers + summary.decliners).toBeLessThanOrEqual(3);
    expect(summary.advancers).toBe(stats.filter((row) => (row.change1d ?? 0) > 0).length);
    expect(summary.provenance).toMatchObject({ isDemo: true, asOf: "2026-11-19" });
    expect(summary.disclaimer).toMatch(/not a portfolio/);

    const none = await getFollowedIndicesSummary("nobody");
    expect(none).toMatchObject({ count: 0, withTrackRecord: 0, asOf: null, advancers: 0 });
    expect(none.average.change1d).toBeNull();

    // An index whose history is shorter than a period is left out of that period's average.
    await db
      .insert(indexFollows)
      .values({ userId: f.alice, indexId: ids["brazil-duo"], createdAt: daysAgo(1) });
    const alice = await getFollowedIndicesSummary(f.alice);
    expect(alice).toMatchObject({ count: 2, sampleSize: { change1d: 2, ret1y: 1, ret3m: 2 } });
  });

  it("list the indices that hold a security, with its weight in each", async () => {
    const memberships = await getSecurityIndexMemberships(f.sec("AAPL.XNAS"), null);
    expect(memberships.map((entry) => entry.index.slug)).toEqual(["us-tech", "broad-five"]);
    expect(memberships[0].targetWeight).toBeCloseTo(1 / 3, 12);
    expect(memberships[1].targetWeight).toBe(0.25);
    for (const entry of memberships) {
      expect(entry.currentWeight).toBeGreaterThan(0);
      expect(entry.currentWeight).toBeLessThan(1);
    }
    const [stats] = await db
      .select()
      .from(indexStats)
      .where(eq(indexStats.indexId, ids["us-tech"]));
    expect(memberships[0].currentWeight).toBe(stats.currentWeights[f.sec("AAPL.XNAS")]);
    expect(await getSecurityIndexMemberships(f.sec("GONE.XNYS"), null)).toEqual([]);
    // Alice's private index and draft also hold Apple, but only she is told.
    const own = await getSecurityIndexMemberships(f.sec("AAPL.XNAS"), { id: f.alice });
    expect(own.map((entry) => entry.index.slug).sort()).toEqual([
      "alice-draft",
      "alice-secret",
      "broad-five",
      "us-tech",
    ]);
  });
});

describe("getIndexDetail market caps", () => {
  it("converts market caps to the index currency so listings in different currencies compare", async () => {
    const detail = await getIndexDetail("global-energy", null);
    if (!detail) throw new Error("expected the index to be visible");
    expect(detail.currency).toBe("USD");
    const bySymbol = new Map(detail.constituents.map((row) => [row.symbol, row]));
    const usd = bySymbol.get("XOM.XNYS");
    const brl = bySymbol.get("PETR4.BVMF");
    const gbp = bySymbol.get("SHEL.XLON");
    if (!usd || !brl || !gbp) throw new Error("expected three constituents");
    // Same currency: unchanged. Others: converted, in the direction the currency implies.
    expect(usd.marketCapInIndexCurrency).toBeCloseTo(usd.marketCap ?? Number.NaN, 2);
    expect(brl.currency).toBe("BRL");
    expect(brl.marketCapInIndexCurrency).toBeGreaterThan(0);
    expect(brl.marketCapInIndexCurrency).toBeLessThan((brl.marketCap ?? 0) / 2);
    expect(gbp.marketCapInIndexCurrency).toBeGreaterThan(gbp.marketCap ?? Number.POSITIVE_INFINITY);
    // The display fields are untouched.
    expect(brl.marketCap).toBeGreaterThan(0);

    // In the listing currency itself nothing is converted.
    const local = await getIndexDetail("brazil-duo", null);
    for (const row of local?.constituents ?? []) {
      expect(row.marketCapInIndexCurrency).toBeCloseTo(row.marketCap ?? Number.NaN, 2);
    }
  });
});

describe("getIndexDetail", () => {
  it("returns everything the index page shows", async () => {
    const detail = await getIndexDetail("US-Tech", { id: f.bob });
    if (!detail) throw new Error("expected the index to be visible");
    const [stats] = await db.select().from(indexStats).where(eq(indexStats.indexId, detail.id));
    expect(detail).toMatchObject({
      slug: "us-tech",
      name: "US Tech Leaders",
      category: "technology",
      tags: ["megacap"],
      type: "curated",
      status: "published",
      visibility: "public",
      baseValue: 1000,
      startDate: "2024-01-02",
      currency: "USD",
      defaultReturnType: "total",
      creator: { username: "alice", displayName: "Alice", bio: "" },
      benchmark: { id: "sp500", proxyTicker: "SPY", note: "tracked via SPY (ETF proxy)" },
      hasTrackRecord: true,
      trackRecordReason: null,
      provenance: { isDemo: true, asOf: "2026-11-19" },
      weightingMethod: "equal",
      rebalanceFrequency: "quarterly",
      compositionPending: false,
      compositionEffectiveFrom: "2024-01-02",
      counts: { followers: 3, likes: 0, comments: 0, saves: 0, forks: 0 },
      viewer: { isSignedIn: true, isOwner: false, following: true, saved: false, liked: false },
      forkedFrom: null,
    });
    expect(detail.badges).toEqual(["demo_data"]);

    // Performance: total-return figures equal the cached statistics; price return is separate.
    expect(detail.performance).toMatchObject({
      asOf: "2026-11-19",
      effectiveStart: "2024-01-02",
      liveFrom: "2026-10-11",
      hasBacktest: true,
      hasLive: true,
    });
    const total = detail.performance?.total;
    expect(total?.value).toBe(stats.value);
    expect(total?.returns).toMatchObject({
      "1D": stats.change1d,
      "1W": stats.ret1w,
      "1M": stats.ret1m,
      YTD: stats.retYtd,
      "1Y": stats.ret1y,
      "5Y": null,
      ALL: stats.retAll,
    });
    expect(total?.liveReturn).toBe(stats.liveReturn);
    expect(total?.liveReturn).not.toBeNull();
    expect(detail.performance?.price.returns.ALL).toBe(stats.prRetAll);
    expect(detail.performance?.price.returns.ALL).not.toBe(total?.returns.ALL);

    // Constituents: reference facts plus demo prices, target and drifted weights.
    expect(detail.constituents.map((row) => row.ticker)).toEqual(["AAPL", "MSFT", "NVDA"]);
    const nvidia = detail.constituents[2];
    expect(nvidia).toMatchObject({
      symbol: "NVDA.XNAS",
      position: 2,
      company: { name: "Nvidia" },
      exchange: { mic: "XNAS", code: "NASDAQ" },
      sector: "Technology",
      industry: "Semiconductors",
      country: "US",
      countryName: "United States",
      currency: "USD",
      isActive: true,
      priceAsOf: "2026-11-19",
      rationale: null,
      evidence: null,
    });
    for (const row of detail.constituents) {
      expect(row.targetWeight).toBeCloseTo(1 / 3, 12);
      expect(row.currentWeight).toBe(stats.currentWeights[row.securityId]);
      expect(row.price).toBeGreaterThan(0);
      expect(row.marketCap).toBeGreaterThan(1e9);
      expect(Math.abs(row.change1d ?? 1)).toBeLessThan(0.3);
    }
    const sum = (slices: { weight: number }[]) =>
      slices.reduce((acc, slice) => acc + slice.weight, 0);
    expect(sum(detail.constituents.map((row) => ({ weight: row.currentWeight ?? 0 })))).toBeCloseTo(
      1,
      10,
    );
    expect(detail.exposures.sector).toEqual([
      { key: "Technology", label: "Technology", weight: 1 },
    ]);
    expect(detail.exposures.country).toMatchObject([{ key: "US", label: "United States" }]);
    expect(detail.exposures.company).toHaveLength(3);
    expect(sum(detail.exposures.company)).toBeCloseTo(1, 10);

    // Methodology, versions and the audit log.
    expect(detail.methodology.summary).toMatch(/Equal-weighted/);
    expect(detail.methodology.sections).toHaveLength(10);
    expect(detail.methodology.disclaimer).toMatch(/not a regulated benchmark/);
    expect(detail.versions).toMatchObject([
      {
        version: 1,
        effectiveFrom: "2024-01-02",
        isCurrent: true,
        isPending: false,
        constituentsCount: 3,
        added: [],
        removed: [],
      },
    ]);
    expect(detail.events.at(-1)).toMatchObject({ type: "inception", date: "2024-01-02" });
    expect(detail.events[0].date >= detail.events.at(-1)!.date).toBe(true);
    expect(detail.events.filter((event) => event.type === "rebalance").length).toBeGreaterThan(8);
    expect(detail.warnings).toEqual(stats.warnings);

    // Similar: broad-five shares Apple and Microsoft; nothing else shares a company or the category.
    expect(detail.similar.map((card) => card.slug)).toEqual(["broad-five"]);
    expect(detail.similar[0].viewer.following).toBe(true);
  });

  it("returns null for unknown or malformed slugs", async () => {
    for (const slug of ["nope", "", "UPPER CASE", "a".repeat(200), "us-tech/../x"]) {
      expect(await getIndexDetail(slug, null), slug).toBeNull();
      expect(await getIndexSeries(slug, null), slug).toBeNull();
      expect(await getIndexCsv(slug, null, "values"), slug).toBeNull();
    }
  });
});

describe("getIndexSeries", () => {
  it("returns the period's points with the backtest / live boundary", async () => {
    const [stats] = await db
      .select()
      .from(indexStats)
      .where(eq(indexStats.indexId, ids["us-tech"]));
    const month = await getIndexSeries("us-tech", null, { period: "1M" });
    if (!month) throw new Error("expected a series");
    expect(month).toMatchObject({
      slug: "us-tech",
      period: "1M",
      returnType: "total",
      currency: "USD",
      hasTrackRecord: true,
      asOf: "2026-11-19",
      liveFrom: "2026-10-11",
      firstLiveDate: "2026-10-19",
      benchmark: null,
      intraday: null,
      provenance: { isDemo: true, asOf: "2026-11-19" },
    });
    expect(month.points[0]).toMatchObject({ date: "2026-10-19", isBacktest: false });
    expect(month.points.at(-1)).toMatchObject({ date: "2026-11-19", value: stats.value });
    expect(month.periodReturn).toBeCloseTo(stats.ret1m ?? Number.NaN, 12);

    // Published 40 days ago: a 3-month window crosses the boundary.
    const quarter = await getIndexSeries("us-tech", null, { period: "3M" });
    expect(quarter?.points[0]).toMatchObject({ date: "2026-08-19", isBacktest: true });
    expect(quarter?.firstLiveDate).toBe("2026-10-12");
    expect(quarter?.points.find((point) => !point.isBacktest)?.date).toBe("2026-10-12");
    expect(quarter?.periodReturn).toBeCloseTo(stats.ret3m ?? Number.NaN, 12);

    const all = await getIndexSeries("us-tech", null, { period: "ALL", returnType: "price" });
    const stored = await db
      .select()
      .from(indexValues)
      .where(eq(indexValues.indexId, ids["us-tech"]));
    expect(all?.points).toHaveLength(stored.length);
    expect(all?.points[0]).toMatchObject({ date: "2024-01-02", value: 1000, isBacktest: true });
    expect(all?.returnType).toBe("price");
    expect(all?.periodReturn).toBeCloseTo(stats.prRetAll ?? Number.NaN, 12);

    // History is shorter than five years: everything is drawn, but no 5Y return is claimed.
    const five = await getIndexSeries("us-tech", null, { period: "5Y" });
    expect(five?.points).toHaveLength(stored.length);
    expect(five?.periodReturn).toBeNull();
  });

  it("adds the benchmark rebased to the index level on the first shared date", async () => {
    const series = await getIndexSeries("us-tech", null, { period: "1Y", withBenchmark: true });
    if (!series?.benchmark) throw new Error("expected a benchmark");
    expect(series.benchmark).toMatchObject({
      id: "sp500",
      proxyTicker: "SPY",
      proxySymbol: "SPY.ARCX",
      note: "tracked via SPY (ETF proxy)",
      currency: "USD",
    });
    expect(series.benchmark.points.map((point) => point.date)).toEqual(
      series.points.map((point) => point.date),
    );
    expect(series.benchmark.points[0].value).toBe(series.points[0].value);
    const last = series.benchmark.points.at(-1)!.value;
    expect(series.benchmark.periodReturn).toBeCloseTo(last / series.points[0].value - 1, 12);
    expect(Math.abs(series.benchmark.periodReturn ?? 9)).toBeLessThan(2);

    // A benchmark in another currency is converted into the index currency (BRL here).
    const brl = await getIndexSeries("brazil-duo", null, { period: "3M", withBenchmark: "sp500" });
    expect(brl?.currency).toBe("BRL");
    expect(brl?.benchmark?.currency).toBe("BRL");
    expect(brl?.benchmark?.points[0].value).toBe(brl?.points[0].value);
    expect(
      (await getIndexSeries("us-tech", null, { withBenchmark: "unknown" }))?.benchmark,
    ).toBeNull();
    expect((await getIndexSeries("us-tech", null, { withBenchmark: false }))?.benchmark).toBeNull();
  });

  it("derives an intraday path for 1D that starts at the previous close and ends on the close", async () => {
    for (const slug of ["us-tech", "global-energy", "europe-pair"]) {
      const day = await getIndexSeries(slug, null, { period: "1D" });
      if (!day?.intraday) throw new Error(`expected intraday points for ${slug}`);
      expect(day.points).toHaveLength(2);
      const [previous, close] = day.points;
      expect(day.intraday).toMatchObject({ date: "2026-11-19", previousClose: previous.value });
      const { points } = day.intraday;
      expect(points.length).toBeGreaterThanOrEqual(79);
      expect(points.at(-1)!.value).toBeCloseTo(close.value, 9);
      expect(Math.abs(points[0].value / previous.value - 1)).toBeLessThan(0.02);
      expect(points.map((point) => point.time)).toEqual(
        [...points.map((point) => point.time)].sort(),
      );
      expect(new Set(points.map((point) => point.time)).size).toBe(points.length);
      const low = Math.min(previous.value, close.value) * 0.9;
      const high = Math.max(previous.value, close.value) * 1.1;
      expect(points.every((point) => point.value > low && point.value < high)).toBe(true);
      expect(day.periodReturn).toBeCloseTo(close.value / previous.value - 1, 12);
    }
    // Sessions in London, São Paulo and New York do not overlap completely: more distinct times.
    const global = await getIndexSeries("global-energy", null, { period: "1D" });
    expect(global!.intraday!.points.length).toBeGreaterThan(79);
    expect((await getIndexSeries("us-tech", null, { period: "1W" }))?.intraday).toBeNull();
  });
});

/** Splits an export into its `# ` note lines and the table (header first). */
function csvParts(content: string): { notes: string[]; lines: string[] } {
  const all = content.trimEnd().split("\r\n");
  const isNote = (line: string) => line.startsWith("# ") || line.startsWith('"# ');
  return { notes: all.filter(isNote), lines: all.filter((line) => !isNote(line)) };
}

/** Every cell of an RFC 4180 CSV text. */
function csvCells(content: string): string[][] {
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < content.length; i += 1) {
    const char = content[i];
    const row = rows[rows.length - 1];
    if (quoted) {
      if (char === '"' && content[i + 1] === '"') {
        row[row.length - 1] += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else row[row.length - 1] += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") row.push("");
    else if (char === "\r" && content[i + 1] === "\n") {
      rows.push([""]);
      i += 1;
    } else row[row.length - 1] += char;
  }
  return rows.filter((row) => row.length > 1 || row[0] !== "");
}

describe("getIndexCsv", () => {
  it("exports constituents with weights, prices and the data label", async () => {
    await db
      .update(companies)
      .set({ name: '=Nvidia, "the" GPU maker' })
      .where(eq(companies.name, "Nvidia"));
    const csv = await getIndexCsv("us-tech", null, "constituents");
    await db
      .update(companies)
      .set({ name: "Nvidia" })
      .where(eq(companies.name, '=Nvidia, "the" GPU maker'));
    if (!csv) throw new Error("expected a file");
    expect(csv.filename).toBe("us-tech-constituents-2026-11-19.csv");
    const { notes, lines } = csvParts(csv.content);
    expect(notes[0]).toBe("# US Tech Leaders: companies and weights (as of 2026-11-19)");
    expect(notes[1]).toMatch(/^# Data source: .+\(DEMO DATA: simulated prices/);
    expect(notes.join("\n")).toMatch(/current_weight_pct is where prices have moved it since/);
    expect(notes.at(-1)).toMatch(/not a fund or an investable product/);
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe(
      "company,ticker,exchange,symbol,sector,industry,country,target_weight_pct,current_weight_pct,price,price_currency,change_1d_pct,market_cap,prices_as_of,rationale,data_source,demo_data",
    );
    expect(lines[1]).toMatch(
      /^Apple,AAPL,NASDAQ,AAPL\.XNAS,Technology,,United States,33\.3333,\d+\.\d+,\d/,
    );
    expect(lines[1]).toMatch(/,2026-11-19,,[^,]+,yes$/);
    // Market caps are whole currency units (shares x price carries float noise).
    for (const line of lines.slice(1, 3)) expect(line.split(",")[12]).toMatch(/^\d+$/);
    // A name that looks like a formula is neutralised, and quotes and commas are escaped.
    expect(lines[3].startsWith(`"'=Nvidia, ""the"" GPU maker",NVDA,`)).toBe(true);
  });

  it("exports daily values marked backtest or live", async () => {
    const csv = await getIndexCsv("us-tech", { id: f.bob }, "values");
    if (!csv) throw new Error("expected a file");
    expect(csv.filename).toBe("us-tech-values-2026-11-19.csv");
    const { notes, lines } = csvParts(csv.content);
    expect(notes[0]).toBe("# US Tech Leaders: daily index values (as of 2026-11-19)");
    expect(notes.join("\n")).toMatch(/Base value 1000 on the start date/);
    const stored = await db
      .select()
      .from(indexValues)
      .where(eq(indexValues.indexId, ids["us-tech"]));
    expect(lines).toHaveLength(stored.length + 1);
    expect(lines[0]).toBe(
      "date,price_return_level,total_return_level,track_record,currency,data_source,demo_data",
    );
    expect(lines[1]).toMatch(/^2024-01-02,1000,1000,backtest,USD,[^,]+,yes$/);
    expect(lines.at(-1)).toMatch(/^2026-11-19,[\d.]+,[\d.]+,live,USD,[^,]+,yes$/);
    expect(lines.filter((line) => line.includes(",live,"))).toHaveLength(
      stored.filter((row) => !row.isBacktest).length,
    );
  });
});

describe("provenance of mixed data", () => {
  it("labels a DTO demo as soon as any of its prices comes from the demo provider", async () => {
    const id = ids["us-tech"];
    const [original] = await db.select().from(indexStats).where(eq(indexStats.indexId, id));
    // A cache row left behind by a licensed provider, read while the demo provider is active
    // (the provider was switched and the recomputation has not happened or failed).
    await db
      .update(indexStats)
      .set({ isDemo: false, dataSource: "Licensed Feed" })
      .where(eq(indexStats.indexId, id));
    try {
      // Figures that come from the cache row alone keep its label.
      const card = (await listIndexCards({ ids: [id] }, null)).items[0];
      expect(card.provenance).toMatchObject({ isDemo: false, source: "Licensed Feed" });
      const cached = await getIndexSeries("us-tech", null, { period: "1Y" });
      expect(cached?.provenance.isDemo).toBe(false);
      const values = await getIndexCsv("us-tech", null, "values");
      expect(csvParts(values?.content ?? "").lines[1]).toMatch(/,Licensed Feed,no$/);

      // Anything that adds prices of the current (demo) provider is demo data.
      const detail = await getIndexDetail("us-tech", null);
      expect(detail?.constituents[0].price).toBeGreaterThan(0);
      expect(detail?.provenance.isDemo).toBe(true);
      expect(detail?.badges).toContain("demo_data");
      const withBenchmark = await getIndexSeries("us-tech", null, {
        period: "1Y",
        withBenchmark: true,
      });
      expect(withBenchmark?.benchmark).not.toBeNull();
      expect(withBenchmark?.provenance.isDemo).toBe(true);
      const intraday = await getIndexSeries("us-tech", null, { period: "1D" });
      expect(intraday?.intraday).not.toBeNull();
      expect(intraday?.provenance.isDemo).toBe(true);
      const constituents = await getIndexCsv("us-tech", null, "constituents");
      expect(csvParts(constituents?.content ?? "").lines[1]).toMatch(/,yes$/);
    } finally {
      await db
        .update(indexStats)
        .set({ isDemo: original.isDemo, dataSource: original.dataSource })
        .where(eq(indexStats.indexId, id));
    }
  });
});

describe("compareIndices", () => {
  it("rebases series to a common start and measures weight overlap", async () => {
    const result = await compareIndices(["us-tech", "broad-five", "brazil-duo", "us-tech"], null, {
      period: "ALL",
    });
    expect(result).toMatchObject({
      period: "ALL",
      returnType: "total",
      asOf: "2026-11-19",
      notFound: [],
    });
    expect(result.indices.map((entry) => entry.slug)).toEqual([
      "us-tech",
      "broad-five",
      "brazil-duo",
    ]);
    // brazil-duo starts last, so everything is compared from its first day.
    expect(result.commonStart).toBe("2026-06-01");
    for (const entry of result.indices) {
      expect(entry.points[0]).toMatchObject({ date: "2026-06-01", value: 100 });
      expect(entry.points.at(-1)?.date).toBe("2026-11-19");
      expect(entry.windowReturn).toBeCloseTo(entry.points.at(-1)!.value / 100 - 1, 12);
      expect(entry.stats?.asOf).toBe("2026-11-19");
      expect(entry.provenance.isDemo).toBe(true);
    }
    expect(result.indices[2]).toMatchObject({
      currency: "BRL",
      constituentsCount: 2,
      effectiveStart: "2026-06-01",
    });
    const [stats] = await db
      .select()
      .from(indexStats)
      .where(eq(indexStats.indexId, ids["brazil-duo"]));
    expect(result.indices[2].windowReturn).toBeCloseTo(stats.retAll ?? Number.NaN, 12);

    const overlap = (a: string, b: string) =>
      result.overlaps.find((pair) => pair.a === a && pair.b === b);
    expect(result.overlaps).toHaveLength(3);
    const techVsBroad = overlap("us-tech", "broad-five");
    expect(techVsBroad?.sharedConstituents).toBe(2);
    expect(techVsBroad?.overlap).toBeGreaterThan(0.3);
    expect(techVsBroad?.overlap).toBeLessThan(0.7);
    expect(overlap("us-tech", "brazil-duo")).toMatchObject({ overlap: 0, sharedConstituents: 0 });
    expect(overlap("broad-five", "brazil-duo")?.sharedConstituents).toBe(1);

    const price = await compareIndices(["us-tech", "global-energy"], null, {
      period: "1Y",
      returnType: "price",
    });
    expect(price.commonStart).toBe("2025-11-19");
    const [tech] = await db.select().from(indexStats).where(eq(indexStats.indexId, ids["us-tech"]));
    expect(price.indices[0].stats?.returns.ALL).toBeCloseTo(tech.prRetAll ?? Number.NaN, 12);
    expect(price.indices[0].points.some((point) => point.isBacktest)).toBe(true);
    expect(price.indices[0].points.some((point) => !point.isBacktest)).toBe(true);
  });

  it("ignores unknown slugs and compares at most five indices", async () => {
    const empty = await compareIndices(["nope", "Bad Slug!"], null);
    expect(empty).toMatchObject({ indices: [], overlaps: [], commonStart: null, asOf: null });
    expect(empty.notFound).toEqual(["nope", "bad slug!"]);
    const many = await compareIndices([...Object.keys(ids), "alice-secret"], { id: f.alice });
    expect(many.indices).toHaveLength(5);
    expect(many.overlaps).toHaveLength(10);
  });
});

describe("performance", () => {
  it("serves a page of cards and an index page well within the budget once warm", async () => {
    for (let i = 0; i < 25; i += 1) {
      await createPublished(f, f.carol, {
        name: `Filler ${i}`,
        constituents: members(f, [
          "AAPL.XNAS",
          "MSFT.XNAS",
          "NVDA.XNAS",
          "JPM.XNYS",
          "XOM.XNYS",
          "ASML.XAMS",
          "SHEL.XLON",
          "PETR4.BVMF",
          "ITUB4.BVMF",
        ]),
        startDate: "2019-01-02",
      });
    }
    const median = async (run: () => Promise<unknown>) => {
      await run();
      const samples: number[] = [];
      for (let i = 0; i < 7; i += 1) {
        const started = performance.now();
        await run();
        samples.push(performance.now() - started);
      }
      return samples.sort((a, b) => a - b)[3];
    };
    const viewer = { id: f.bob };
    const cards = await median(async () => {
      const page = await listIndexCards({ sort: "trending", limit: 24 }, viewer);
      expect(page.items).toHaveLength(24);
    });
    const filtered = await median(() =>
      listIndexCards({ sort: "performance", period: "1Y", country: "BR", limit: 24 }, viewer),
    );
    const detail = await median(() => getIndexDetail("filler-3", viewer));
    const series = await median(() =>
      getIndexSeries("filler-3", viewer, { period: "ALL", withBenchmark: true }),
    );
    console.info(
      `[perf] cards ${cards.toFixed(1)} ms, filtered cards ${filtered.toFixed(1)} ms, detail ${detail.toFixed(1)} ms, series ${series.toFixed(1)} ms`,
    );
    expect(cards).toBeLessThan(150);
    expect(filtered).toBeLessThan(150);
    expect(detail).toBeLessThan(150);
    expect(series).toBeLessThan(150);
  });
});

// These create further indices, so they run after everything that counts the fixtures.
describe("getIndexDetail while an edited version is pending", () => {
  it("says which version the figures belong to and never mixes the two", async () => {
    const index = await createPublished(f, f.alice, {
      name: "Pending Detail",
      weightingMethod: "custom",
      rebalanceFrequency: "none",
      constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "XOM.XNYS"], [0.6, 0.3, 0.1]),
    });
    await ensureIndexFresh(index.id);
    const before = await getIndexDetail(index.slug, null);
    if (!before) throw new Error("expected the index to be visible");
    expect(before.compositionPending).toBe(false);
    expect(before.inForce).toBeNull();
    expect(before.constituents.every((row) => row.currentWeight !== null)).toBe(true);

    // Same companies, new method: the member set alone cannot tell the versions apart.
    unwrap(
      await updatePublishedIndex(f.alice, {
        ...draftInput(f, { name: "Pending Detail" }),
        category: "technology",
        id: index.id,
        weightingMethod: "equal",
        rebalanceFrequency: "monthly",
        constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "XOM.XNYS", "JPM.XNYS"]),
      }),
    );
    const detail = await getIndexDetail(index.slug, null);
    if (!detail) throw new Error("expected the index to be visible");

    // The newest version is what the listed composition and top-level method describe…
    expect(detail).toMatchObject({
      compositionPending: true,
      compositionEffectiveFrom: "2026-11-20",
      weightingMethod: "equal",
      rebalanceFrequency: "monthly",
    });
    expect(detail.constituents).toHaveLength(4);
    expect(detail.constituents.every((row) => row.targetWeight === 0.25)).toBe(true);
    // …and it has no drifted weights yet.
    expect(detail.constituents.every((row) => row.currentWeight === null)).toBe(true);

    // The version in force is the one every figure was calculated with.
    expect(detail.inForce).toMatchObject({
      weightingMethod: "custom",
      rebalanceFrequency: "none",
      constituentCount: 3,
      effectiveFrom: "2024-01-02",
    });
    expect(detail.inForce?.methodology.summary).toBe(before.methodology.summary);
    expect(detail.inForce?.methodology.summary).not.toBe(detail.methodology.summary);
    expect(detail.inForce?.constituents.map((row) => row.targetWeight)).toEqual(
      before.constituents.map((row) => row.targetWeight),
    );
    expect(detail.inForce?.constituents[0].targetWeight).toBeCloseTo(0.6, 12);
    expect(detail.inForce?.constituents.map((row) => row.currentWeight)).toEqual(
      before.constituents.map((row) => row.currentWeight),
    );
    expect(detail.performance).toEqual(before.performance);
    // Exposures are the in-force version's drifted weights: three companies, not four at 25%.
    expect(detail.exposures).toEqual(before.exposures);
    expect(detail.exposures.company).toHaveLength(3);
  });
});

describe("getIndexCsv on awkward indices", () => {
  it("keeps a hostile index name inside one cell that no spreadsheet reads as a formula", async () => {
    const hostile = 'Tech,=HYPERLINK("http://evil.example/"),';
    const index = await createPublished(f, f.alice, {
      name: hostile,
      constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS"]),
    });
    for (const kind of ["constituents", "values"] as const) {
      const csv = await getIndexCsv(index.slug, null, kind);
      if (!csv) throw new Error("expected a file");
      const cells = csvCells(csv.content);
      // The first line is a single cell holding the whole title.
      expect(cells[0], kind).toHaveLength(1);
      expect(cells[0][0], kind).toMatch(/^# Tech,=HYPERLINK\("http:\/\/evil\.example\/"\),: /);
      for (const cell of cells.flat()) {
        if (cell !== "" && Number.isFinite(Number(cell))) continue;
        expect(cell, kind).not.toMatch(/^[=+\-@\t\r]/);
      }
      expect(csv.filename).not.toMatch(/[=",]/);
    }
  });

  it("while an edit is pending, lists the version in force and names the date of the new one", async () => {
    const index = await createPublished(f, f.alice, {
      name: "Pending Export",
      weightingMethod: "custom",
      constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "JPM.XNYS"], [0.6, 0.3, 0.1]),
    });
    await ensureIndexFresh(index.id);
    unwrap(
      await updatePublishedIndex(f.alice, {
        ...draftInput(f, { name: "Pending Export" }),
        category: "technology",
        id: index.id,
        weightingMethod: "equal",
        rebalanceFrequency: "quarterly",
        constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "JPM.XNYS"]),
      }),
    );
    const csv = await getIndexCsv(index.slug, null, "constituents");
    if (!csv) throw new Error("expected a file");
    const { notes, lines } = csvParts(csv.content);
    expect(notes.join("\n")).toMatch(
      /calculated with today \(in force since 2024-01-02\)\. A new composition of 3 companies takes effect on 2026-11-20/,
    );
    // Targets are the in-force (custom) ones, next to that same version's drifted weights.
    const targets = lines.slice(1).map((line) => Number(line.split(",")[7]));
    expect(targets).toEqual([60, 30, 10]);
    const current = lines.slice(1).map((line) => Number(line.split(",")[8]));
    expect(current.reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(100, 2);
    expect(current.every((weight) => weight > 0 && weight !== 100 / 3)).toBe(true);
  });
});
