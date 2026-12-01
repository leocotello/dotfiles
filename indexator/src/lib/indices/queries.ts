/**
 * Single-index reads: the detail page, chart series, comparison, CSV export and the builder's
 * edit payload. Every function resolves the index through `./access` first; what the viewer may
 * not see is reported as `null` (callers answer 404), exactly like an index that does not exist.
 */

import "server-only";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";

import {
  comments,
  db,
  indexFollows,
  indexLikes,
  indexSaves,
  indexStats,
  indexValues,
  indices,
  users,
  type Index,
  type IndexStats,
} from "@/lib/db";
import { benchmarkProxyNote } from "@/lib/domain/benchmarks";
import { countryName } from "@/lib/domain/countries";
import { DEFAULT_PERIOD } from "@/lib/domain/methodology";
import {
  computePerformanceStats,
  describeMethodology,
  weightOverlap,
  type IndexPoint,
  type ISODate,
  type PeriodKey,
  type ReturnType,
} from "@/lib/engine";
import {
  getBenchmarkById,
  getMarketData,
  getSecuritiesByIds,
  isSelectableForIndex,
  toSecurityRef,
  type MarketDataService,
  type SecurityListItem,
} from "@/lib/market";
import { addDays, lookbackDate, toISODate } from "@/lib/utils/dates";

import { findVisibleIndexBySlug, normalizeSlug, visibleToViewer } from "./access";
import { getSimilarIndices } from "./cards";
import {
  compositionWeights,
  ensureIndexFresh,
  exposuresOf,
  liveFromOf,
  loadIndexVersions,
  marketCapsIn,
  type VersionWithConstituents,
} from "./compute";
import { requestTime } from "./request-time";
import { MAX_COMPARED_INDICES } from "./schemas";
import type {
  ComparedIndex,
  ConstituentRef,
  IndexAttribution,
  IndexBadge,
  IndexBenchmarkInfo,
  IndexComparison,
  IndexConstituentRow,
  IndexCsv,
  IndexCsvKind,
  IndexDetail,
  IndexEditData,
  IndexIntraday,
  IndexPerformance,
  IndexSeries,
  IndexSeriesBenchmark,
  IndexSeriesOptions,
  IndexSeriesPoint,
  IndexVersionSummary,
  Viewer,
} from "./types";

/** Extra days of benchmark prices fetched before a window, so its first date can be forward-filled. */
const BENCHMARK_LEAD_DAYS = 10;

/* ------------------------------------ helpers ---------------------------------- */

/** Brings the cache up to date; a failure is logged and the page falls back to what is cached. */
async function refreshQuietly(indexId: string): Promise<void> {
  try {
    await ensureIndexFresh(indexId);
  } catch (error) {
    console.error(`[indices] Could not refresh index ${indexId}:`, error);
  }
}

function currentVersionOf(
  index: Pick<Index, "currentVersionId">,
  versions: readonly VersionWithConstituents[],
): VersionWithConstituents | undefined {
  return (
    versions.find((version) => version.id === index.currentVersionId) ??
    versions[versions.length - 1]
  );
}

/** `true` when the row holds computed figures rather than only the "nothing to compute" marker. */
function hasFigures<T extends Pick<IndexStats, "effectiveStart">>(
  cache: T | null | undefined,
): cache is T {
  return cache != null && cache.effectiveStart !== null;
}

/**
 * Where the figures of a DTO come from. The cached series says so itself (`index_stats.isDemo`
 * is written with the provider that computed it). `withLivePrices` marks a DTO that also carries
 * prices read from the current provider (quotes, a benchmark line, an intraday path): it is demo
 * data as soon as either source is, so simulated prices can never ride on a cache row that was
 * computed from real data.
 */
function provenanceOf(
  cache: Pick<IndexStats, "dataSource" | "isDemo" | "asOf" | "effectiveStart"> | null | undefined,
  market: MarketDataService,
  withLivePrices = false,
) {
  return {
    source: cache?.dataSource ?? market.info.name,
    isDemo: (cache?.isDemo ?? market.info.isDemo) || (withLivePrices && market.info.isDemo),
    asOf: cache && hasFigures(cache) ? cache.asOf : null,
    delayMinutes: market.info.delayMinutes,
  };
}

/** The index another one was duplicated from, when `viewer` may see it. */
async function loadAttribution(
  forkedFromId: string | null,
  viewer: Viewer,
): Promise<IndexAttribution | null> {
  if (!forkedFromId) return null;
  const [row] = await db
    .select({
      slug: indices.slug,
      name: indices.name,
      username: users.username,
      displayName: users.displayName,
    })
    .from(indices)
    .innerJoin(users, eq(users.id, indices.ownerId))
    .where(and(eq(indices.id, forkedFromId), visibleToViewer(viewer)))
    .limit(1);
  return row
    ? {
        slug: row.slug,
        name: row.name,
        creator: { username: row.username, displayName: row.displayName },
      }
    : null;
}

async function loadBenchmarkInfo(benchmarkId: string | null): Promise<IndexBenchmarkInfo | null> {
  if (!benchmarkId) return null;
  const benchmark = await getBenchmarkById(benchmarkId);
  if (!benchmark) return null;
  return {
    id: benchmark.id,
    name: benchmark.name,
    shortName: benchmark.shortName,
    proxyTicker: benchmark.proxy.ticker,
    proxySymbol: benchmark.proxy.symbol,
    note: benchmarkProxyNote({ proxyTicker: benchmark.proxy.ticker }),
  };
}

async function loadPoints(indexId: string): Promise<(IndexPoint & { isBacktest: boolean })[]> {
  return db
    .select({
      date: indexValues.date,
      pr: indexValues.pr,
      tr: indexValues.tr,
      isBacktest: indexValues.isBacktest,
    })
    .from(indexValues)
    .where(eq(indexValues.indexId, indexId))
    .orderBy(asc(indexValues.date));
}

function trackRecordReason(
  index: Pick<Index, "startDate">,
  memberCount: number,
  points: readonly IndexPoint[],
  latest: ISODate,
): string | null {
  if (points.length >= 2) return null;
  if (memberCount === 0) return "No verified track record yet: this index has no companies.";
  if (points.length === 1) {
    return `No verified track record yet: tracking started on ${points[0].date}, and a return can be shown once a second day of prices is available.`;
  }
  return index.startDate > latest
    ? `No verified track record yet: tracking starts on ${index.startDate}.`
    : `No verified track record yet: none of its companies has price data since ${index.startDate}.`;
}

/* ------------------------------------- detail ---------------------------------- */

function toRef(item: SecurityListItem): ConstituentRef {
  return { securityId: item.id, symbol: item.symbol, ticker: item.ticker, name: item.company.name };
}

function summarizeVersions(
  versions: readonly VersionWithConstituents[],
  currentId: string | undefined,
  securities: ReadonlyMap<string, SecurityListItem>,
  latest: ISODate,
): IndexVersionSummary[] {
  const refsOf = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const item = securities.get(id);
      return item ? [toRef(item)] : [];
    });
  return versions
    .map((version, position): IndexVersionSummary => {
      const ids = version.constituents.map((member) => member.securityId);
      const before = position > 0 ? versions[position - 1].constituents : null;
      const previousIds = new Set(before?.map((member) => member.securityId));
      const currentIds = new Set(ids);
      return {
        id: version.id,
        version: version.version,
        effectiveFrom: version.effectiveFrom,
        weightingMethod: version.weightingMethod,
        rebalanceFrequency: version.rebalanceFrequency,
        note: version.note,
        createdAt: version.createdAt,
        constituentsCount: ids.length,
        added: before ? refsOf(ids.filter((id) => !previousIds.has(id))) : [],
        removed: before ? refsOf([...previousIds].filter((id) => !currentIds.has(id))) : [],
        isCurrent: version.id === currentId,
        isPending: version.id === currentId && version.effectiveFrom > latest,
      };
    })
    .reverse();
}

/**
 * Everything the index page shows, in one object: the index and its creator, badges, performance
 * for every period on both return types, provenance, the constituents table with prices,
 * exposures, methodology, version history and event log, social counts, the viewer's own state,
 * attribution and similar indices. `null` when the index does not exist or the viewer may not
 * see it.
 */
export async function getIndexDetail(slug: string, viewer: Viewer): Promise<IndexDetail | null> {
  await requestTime();
  const visible = await findVisibleIndexBySlug(slug, viewer);
  if (!visible) return null;
  await refreshQuietly(visible.id);

  const forks = alias(indices, "forks");
  const countOf = (table: typeof indexFollows | typeof indexLikes | typeof indexSaves) =>
    sql<number>`(select count(*) from ${table} where ${table.indexId} = ${indices.id})`.mapWith(
      Number,
    );
  const reacted = (table: typeof indexFollows | typeof indexLikes | typeof indexSaves) =>
    (viewer
      ? sql`exists (select 1 from ${table} where ${table.indexId} = ${indices.id} and ${table.userId} = ${viewer.id})`
      : sql`0`
    ).mapWith((value) => Number(value) === 1);

  const [head] = await db
    .select({
      index: indices,
      owner: {
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        bio: users.bio,
        avatarColor: users.avatarColor,
        avatarUrl: users.avatarUrl,
        isEditorial: users.isEditorial,
        isSample: users.isSample,
      },
      ownerIsPrivate: users.isPrivate,
      cache: indexStats,
      followers: countOf(indexFollows),
      likes: countOf(indexLikes),
      saves: countOf(indexSaves),
      comments:
        sql<number>`(select count(*) from ${comments} where ${comments.indexId} = ${indices.id} and ${comments.deletedAt} is null)`.mapWith(
          Number,
        ),
      // Forks the viewer cannot see are not counted either.
      forks:
        sql<number>`(select count(*) from "indices" as "forks" where ${forks.forkedFromId} = ${indices.id} and ${visibleToViewer(viewer, forks)})`.mapWith(
          Number,
        ),
      following: reacted(indexFollows),
      saved: reacted(indexSaves),
      liked: reacted(indexLikes),
    })
    .from(indices)
    .innerJoin(users, eq(users.id, indices.ownerId))
    .leftJoin(indexStats, eq(indexStats.indexId, indices.id))
    .where(and(eq(indices.id, visible.id), visibleToViewer(viewer)))
    .limit(1);
  if (!head) return null;
  const { index } = head;
  const isOwner = viewer !== null && viewer.id === index.ownerId;
  // A private profile shows its biography to nobody else (see `getProfile`), so neither does the
  // page of one of its public indices.
  const owner = head.ownerIsPrivate && !isOwner ? { ...head.owner, bio: "" } : head.owner;
  const cache = head.cache && hasFigures(head.cache) ? head.cache : null;

  const market = getMarketData();
  const versions = await loadIndexVersions(index.id);
  const current = currentVersionOf(index, versions);
  const members = current?.constituents ?? [];
  const allIds = [
    ...new Set(versions.flatMap((version) => version.constituents.map((m) => m.securityId))),
  ];
  const [items, points, forkedFrom, benchmark, similar, latest] = await Promise.all([
    getSecuritiesByIds(allIds),
    cache ? loadPoints(index.id) : Promise.resolve([]),
    loadAttribution(index.forkedFromId, viewer),
    loadBenchmarkInfo(index.benchmarkId),
    getSimilarIndices(index, viewer),
    market.latestTradingDate(new Date()),
  ]);
  const securities = new Map(items.map((item) => [item.id, item]));
  const memberItems = members.flatMap((member) => securities.get(member.securityId) ?? []);

  // An edited version waits for its effective date; until then every figure (level, returns,
  // drifted weights) still belongs to the version before it.
  const compositionPending = current !== undefined && current.effectiveFrom > latest;
  const inForceVersion = compositionPending
    ? versions.findLast((version) => version.id !== current?.id && version.effectiveFrom <= latest)
    : undefined;
  const inForceMembers = inForceVersion?.constituents ?? [];
  const inForceItems = inForceMembers.flatMap((member) => securities.get(member.securityId) ?? []);
  const shownItems = [...new Map([...memberItems, ...inForceItems].map((i) => [i.id, i])).values()];
  const [quotes, marketCaps] = await Promise.all([
    market.getQuotes(shownItems.map(toSecurityRef)),
    marketCapsIn(shownItems, index.currency, market),
  ]);

  const engineWeights = cache?.currentWeights ?? {};
  const rowsOf = (
    versionMembers: VersionWithConstituents["constituents"],
    pending: boolean,
  ): { rows: IndexConstituentRow[]; weights: Record<string, number> } => {
    // A pending composition has no drifted weights, even when it has the same members as the
    // one in force (whose weights the engine reports).
    const { weights, inForce } = pending
      ? compositionWeights(versionMembers, {})
      : compositionWeights(versionMembers, engineWeights);
    const rows = versionMembers.flatMap((member) => {
      const item = securities.get(member.securityId);
      if (!item) return [];
      const quote = quotes.get(item.id);
      return [
        {
          securityId: item.id,
          symbol: item.symbol,
          ticker: item.ticker,
          position: member.position,
          company: {
            id: item.company.id,
            slug: item.company.slug,
            name: item.company.name,
            description: item.company.description,
            logoUrl: item.company.logoUrl,
          },
          exchange: { mic: item.exchange.mic, code: item.exchange.code, name: item.exchange.name },
          sector: item.company.sector,
          industry: item.company.industry,
          country: item.company.country,
          countryName: countryName(item.company.country),
          currency: item.currency,
          isActive: item.isActive,
          targetWeight: member.targetWeight,
          currentWeight: inForce && cache ? (weights[item.id] ?? 0) : null,
          price: quote?.price ?? null,
          change1d: quote?.changePct ?? null,
          marketCap: quote?.marketCap ?? null,
          marketCapInIndexCurrency: marketCaps[item.id] ?? null,
          priceAsOf: quote?.asOf ?? null,
          rationale: member.rationale,
          evidence: member.evidence,
        },
      ];
    });
    return { rows, weights };
  };
  const shown = rowsOf(members, compositionPending);
  const constituents = shown.rows;
  const inForceShown = inForceVersion ? rowsOf(inForceMembers, false) : null;

  const liveFrom = liveFromOf(index);
  let performance: IndexPerformance | null = null;
  if (cache && points.length > 0) {
    performance = {
      asOf: points[points.length - 1].date,
      effectiveStart: points[0].date,
      liveFrom,
      hasBacktest: points[0].isBacktest,
      hasLive: !points[points.length - 1].isBacktest,
      total: computePerformanceStats(points, { returnType: "total", liveFrom }),
      price: computePerformanceStats(points, { returnType: "price", liveFrom }),
    };
  }
  const hasTrackRecord = points.length >= 2;
  const provenance = provenanceOf(head.cache, market, quotes.size > 0);
  const warnings = head.cache?.warnings ?? [];

  const methodologyOf = (
    version: VersionWithConstituents | undefined,
    versionItems: readonly SecurityListItem[],
  ) =>
    describeMethodology({
      name: index.name,
      baseValue: index.baseValue,
      currency: index.currency,
      startDate: index.startDate,
      effectiveStart: cache?.effectiveStart ?? null,
      method: version?.weightingMethod ?? "equal",
      rebalance: version?.rebalanceFrequency ?? "quarterly",
      constituentCount: version?.constituents.length ?? 0,
      constituentCurrencies: versionItems.map((item) => item.currency),
      liveFrom,
      // A pending version is not part of the calculation yet.
      versionCount: Math.max(
        versions.filter((v) => v.version <= (version?.version ?? 1)).length,
        1,
      ),
      defaultReturnType: index.defaultReturnType,
      adjustedPrices: market.info.capabilities.adjustedPrices,
      isDemoData: provenance.isDemo,
      dataSource: provenance.source,
      warnings,
    });

  const badges: IndexBadge[] = [];
  if (index.status === "draft") badges.push("draft");
  else if (index.visibility === "private") badges.push("private");
  if (index.isExample) badges.push("example");
  if (index.isEditorPick) badges.push("editor_pick");
  if (owner.isEditorial) badges.push("editorial");
  if (owner.isSample) badges.push("sample_creator");
  if (forkedFrom) badges.push("forked");
  if (provenance.isDemo) badges.push("demo_data");
  if (hasTrackRecord && performance && !performance.hasLive) badges.push("backtest_only");

  return {
    id: index.id,
    slug: index.slug,
    name: index.name,
    tagline: index.tagline,
    thesis: index.thesis,
    category: index.category,
    tags: index.tags,
    icon: index.icon,
    color: index.color,
    type: index.type,
    visibility: index.visibility,
    status: index.status,
    isExample: index.isExample,
    isEditorPick: index.isEditorPick,
    baseValue: index.baseValue,
    startDate: index.startDate,
    currency: index.currency,
    defaultReturnType: index.defaultReturnType,
    eligibility: index.eligibility,
    publishedAt: index.publishedAt,
    createdAt: index.createdAt,
    updatedAt: index.updatedAt,
    creator: owner,
    badges,
    benchmark,
    hasTrackRecord,
    trackRecordReason: trackRecordReason(index, members.length, points, latest),
    performance,
    provenance,
    weightingMethod: current?.weightingMethod ?? "equal",
    rebalanceFrequency: current?.rebalanceFrequency ?? "quarterly",
    constituents,
    compositionPending,
    compositionEffectiveFrom: current?.effectiveFrom ?? null,
    inForce:
      inForceVersion && inForceShown
        ? {
            weightingMethod: inForceVersion.weightingMethod,
            rebalanceFrequency: inForceVersion.rebalanceFrequency,
            methodology: methodologyOf(inForceVersion, inForceItems),
            constituentCount: inForceMembers.length,
            effectiveFrom: inForceVersion.effectiveFrom,
            constituents: inForceShown.rows,
          }
        : null,
    exposures: exposuresOf((inForceShown ?? shown).weights, securities),
    methodology: methodologyOf(current, memberItems),
    warnings,
    versions: summarizeVersions(versions, current?.id, securities, latest),
    events: [...(head.cache?.events ?? [])].reverse(),
    counts: {
      followers: head.followers,
      likes: head.likes,
      comments: head.comments,
      saves: head.saves,
      forks: head.forks,
    },
    viewer: {
      isSignedIn: viewer !== null,
      isOwner,
      following: head.following,
      saved: head.saved,
      liked: head.liked,
    },
    forkedFrom,
    similar,
  };
}

/* ------------------------------------- series ---------------------------------- */

const levelOf = (point: IndexPoint, returnType: ReturnType) =>
  returnType === "total" ? point.tr : point.pr;

/** The cached values of a chart period, starting at its anchor (the last value on or before the look-back date). */
async function loadWindow(indexId: string, period: PeriodKey, asOf: ISODate) {
  const lookback = lookbackDate(period, asOf);
  const from =
    lookback === null
      ? undefined
      : sql`${indexValues.date} >= coalesce((
          select max(${indexValues.date}) from ${indexValues}
          where ${indexValues.indexId} = ${indexId} and ${indexValues.date} <= ${lookback}
        ), '')`;
  const rows = await db
    .select({
      date: indexValues.date,
      pr: indexValues.pr,
      tr: indexValues.tr,
      isBacktest: indexValues.isBacktest,
    })
    .from(indexValues)
    .where(and(eq(indexValues.indexId, indexId), from))
    .orderBy(asc(indexValues.date));
  // Without a value on or before the look-back date the history is shorter than the period.
  const coversPeriod = lookback === null || (rows.length > 0 && rows[0].date <= lookback);
  return { rows, coversPeriod };
}

async function benchmarkWindow(
  benchmarkId: string,
  points: readonly IndexSeriesPoint[],
  returnType: ReturnType,
  currency: string,
  market: MarketDataService,
): Promise<IndexSeriesBenchmark | null> {
  if (points.length < 2) return null;
  const series = await market.getBenchmarkSeries(
    benchmarkId,
    { from: addDays(points[0].date, -BENCHMARK_LEAD_DAYS), to: points[points.length - 1].date },
    currency,
  );
  if (!series) return null;

  const aligned: { date: ISODate; value: number }[] = [];
  let cursor = -1;
  // Both lines start at the index level on the first date they share.
  let start: { index: number; benchmark: number } | null = null;
  for (const point of points) {
    while (cursor + 1 < series.points.length && series.points[cursor + 1].date <= point.date) {
      cursor += 1;
    }
    if (cursor < 0) continue;
    const level = levelOf(series.points[cursor], returnType);
    if (!(level > 0)) continue;
    start ??= { index: point.value, benchmark: level };
    aligned.push({ date: point.date, value: (level / start.benchmark) * start.index });
  }
  if (aligned.length < 2) return null;
  const first = aligned[0].value;
  return {
    id: series.benchmarkId,
    name: series.name,
    shortName: series.shortName,
    proxyTicker: series.proxy.ticker,
    proxySymbol: series.proxy.symbol,
    note: benchmarkProxyNote({ proxyTicker: series.proxy.ticker }),
    currency: series.currency,
    points: aligned,
    periodReturn: first > 0 ? aligned[aligned.length - 1].value / first - 1 : null,
  };
}

/**
 * The latest session's path of an index, from its constituents' intraday prices.
 *
 * Each constituent moves from its previous close along its own intraday path (flat while its
 * market is closed); the paths are combined with the weights at the previous close. The official
 * close also contains effects the intraday prices do not carry (currency moves, dividends, a
 * rebalance), so the path is scaled progressively over the session to end exactly on it.
 */
async function intradayPath(
  weights: Readonly<Record<string, number>>,
  previousClose: number,
  close: number,
  date: ISODate,
  market: MarketDataService,
): Promise<IndexIntraday | null> {
  if (!market.info.capabilities.intraday || !(previousClose > 0) || !(close > 0)) return null;
  const held = Object.keys(weights).filter((id) => weights[id] > 0);
  const refs = (await getSecuritiesByIds(held)).map(toSecurityRef);
  if (refs.length === 0) return null;
  const [quotes, paths] = await Promise.all([
    market.getQuotes(refs),
    Promise.all(refs.map((ref) => market.getIntraday(ref))),
  ]);

  const legs: { weight: number; previousClose: number; path: { time: string; price: number }[] }[] =
    [];
  let total = 0;
  refs.forEach((ref, position) => {
    const quote = quotes.get(ref.id);
    const path = paths[position] ?? [];
    const traded =
      quote !== undefined && quote.asOf === date && quote.previousClose > 0 && quote.price > 0;
    // Weight at the previous close: today's weight with today's own move taken out again.
    const weight = traded ? (weights[ref.id] * quote.previousClose) / quote.price : weights[ref.id];
    total += weight;
    legs.push({
      weight,
      previousClose: traded ? quote.previousClose : 1,
      path: traded ? path.filter((point) => point.price > 0) : [],
    });
  });
  const times = [...new Set(legs.flatMap((leg) => leg.path.map((point) => point.time)))].sort();
  if (times.length === 0 || !(total > 0)) return null;

  const cursors = legs.map(() => -1);
  const raw = times.map((time) => {
    let level = 0;
    legs.forEach((leg, position) => {
      while (
        cursors[position] + 1 < leg.path.length &&
        leg.path[cursors[position] + 1].time <= time
      ) {
        cursors[position] += 1;
      }
      const ratio =
        cursors[position] >= 0 ? leg.path[cursors[position]].price / leg.previousClose : 1;
      level += (leg.weight / total) * ratio;
    });
    return level;
  });
  const correction = close / previousClose / raw[raw.length - 1];
  if (!Number.isFinite(correction) || correction <= 0) return null;
  const last = times.length - 1;
  return {
    date,
    previousClose,
    points: times.map((time, position) => ({
      time,
      value: previousClose * raw[position] * correction ** (last === 0 ? 1 : position / last),
    })),
  };
}

/**
 * The chart data of an index for one period and return type: daily levels flagged backtest /
 * live with the boundary date, optionally a benchmark rebased to the same start, and for `1D` the
 * intraday path when the provider has intraday prices. `null` when the viewer may not see it.
 */
export async function getIndexSeries(
  slug: string,
  viewer: Viewer,
  options: IndexSeriesOptions = {},
): Promise<IndexSeries | null> {
  await requestTime();
  const index = await findVisibleIndexBySlug(slug, viewer);
  if (!index) return null;
  await refreshQuietly(index.id);

  const market = getMarketData();
  const period = options.period ?? DEFAULT_PERIOD;
  const returnType = options.returnType ?? index.defaultReturnType;
  const [cache] = await db
    .select({
      asOf: indexStats.asOf,
      effectiveStart: indexStats.effectiveStart,
      currentWeights: indexStats.currentWeights,
      dataSource: indexStats.dataSource,
      isDemo: indexStats.isDemo,
    })
    .from(indexStats)
    .where(eq(indexStats.indexId, index.id))
    .limit(1);

  const window = hasFigures(cache)
    ? await loadWindow(index.id, period, cache.asOf)
    : { rows: [], coversPeriod: false };
  const points: IndexSeriesPoint[] = window.rows.map((row) => ({
    date: row.date,
    value: levelOf(row, returnType),
    isBacktest: row.isBacktest,
  }));
  const first = points[0];
  const last = points[points.length - 1];

  const benchmarkId =
    options.withBenchmark === true ? index.benchmarkId : options.withBenchmark || null;
  const [benchmark, intraday] = await Promise.all([
    benchmarkId
      ? benchmarkWindow(benchmarkId, points, returnType, index.currency, market)
      : Promise.resolve(null),
    period === "1D" && cache && points.length === 2
      ? intradayPath(cache.currentWeights, first.value, last.value, last.date, market)
      : Promise.resolve(null),
  ]);

  return {
    indexId: index.id,
    slug: index.slug,
    period,
    returnType,
    currency: index.currency,
    hasTrackRecord: points.length >= 2,
    points,
    asOf: last?.date ?? null,
    periodReturn:
      window.coversPeriod && points.length >= 2 && first.value > 0
        ? last.value / first.value - 1
        : null,
    liveFrom: liveFromOf(index),
    firstLiveDate: points.find((point) => !point.isBacktest)?.date ?? null,
    benchmark,
    intraday,
    provenance: provenanceOf(cache, market, benchmark !== null || intraday !== null),
  };
}

/* ------------------------------------ compare ---------------------------------- */

function lastIndexOnOrBefore(points: readonly { date: ISODate }[], date: ISODate): number {
  let found = -1;
  for (let i = 0; i < points.length && points[i].date <= date; i += 1) found = i;
  return found;
}

/**
 * Up to five indices side by side: each series rebased to 100 on the first date all of them
 * cover within the period, statistics per index, and for every pair the share of weight they hold
 * in the same companies. Slugs the viewer may not see are listed in `notFound`, like unknown ones.
 */
export async function compareIndices(
  slugs: readonly string[],
  viewer: Viewer,
  options: { period?: PeriodKey; returnType?: ReturnType } = {},
): Promise<IndexComparison> {
  await requestTime();
  const period = options.period ?? DEFAULT_PERIOD;
  const returnType = options.returnType ?? "total";
  const requested = [...new Set(slugs.map((slug) => slug.trim().toLowerCase()))];
  const valid = requested
    .flatMap((slug) => normalizeSlug(slug) ?? [])
    .slice(0, MAX_COMPARED_INDICES);

  const found = valid.length
    ? await db
        .select()
        .from(indices)
        .where(and(inArray(indices.slug, valid), visibleToViewer(viewer)))
    : [];
  const bySlug = new Map(found.map((index) => [index.slug, index]));
  const ordered = valid.flatMap((slug) => bySlug.get(slug) ?? []);
  const notFound = requested.filter((slug) => !bySlug.has(slug));
  for (const index of ordered) await refreshQuietly(index.id);

  const market = getMarketData();
  const loaded = await Promise.all(
    ordered.map(async (index) => {
      const [[row], versions, points] = await Promise.all([
        db
          .select({
            cache: indexStats,
            username: users.username,
            displayName: users.displayName,
          })
          .from(indices)
          .innerJoin(users, eq(users.id, indices.ownerId))
          .leftJoin(indexStats, eq(indexStats.indexId, indices.id))
          .where(eq(indices.id, index.id))
          .limit(1),
        loadIndexVersions(index.id),
        loadPoints(index.id),
      ]);
      const cache = row?.cache && hasFigures(row.cache) ? row.cache : null;
      const members = currentVersionOf(index, versions)?.constituents ?? [];
      return {
        index,
        cache,
        creator: { username: row?.username ?? "", displayName: row?.displayName ?? "" },
        members,
        points: cache ? points : [],
        weights: compositionWeights(members, cache?.currentWeights ?? {}).weights,
      };
    }),
  );

  // Each index's own window start for the period; the comparison starts where the last one does.
  const starts = loaded.flatMap((entry) => {
    if (entry.points.length === 0) return [];
    const asOf = entry.points[entry.points.length - 1].date;
    const lookback = lookbackDate(period, asOf);
    const anchor = lookback === null ? 0 : Math.max(lastIndexOnOrBefore(entry.points, lookback), 0);
    return [entry.points[anchor].date];
  });
  const commonStart = starts.length ? starts.reduce((a, b) => (a > b ? a : b)) : null;

  const compared: ComparedIndex[] = loaded.map((entry) => {
    const { index, cache, points } = entry;
    const liveFrom = liveFromOf(index);
    let rebased: IndexSeriesPoint[] = [];
    if (commonStart !== null && points.length > 0) {
      const anchor = Math.max(lastIndexOnOrBefore(points, commonStart), 0);
      const base = levelOf(points[anchor], returnType);
      if (base > 0) {
        rebased = points.slice(anchor).map((point) => ({
          date: point.date,
          value: (levelOf(point, returnType) / base) * 100,
          isBacktest: point.isBacktest,
        }));
      }
    }
    return {
      id: index.id,
      slug: index.slug,
      name: index.name,
      color: index.color,
      icon: index.icon,
      currency: index.currency,
      creator: entry.creator,
      constituentsCount: entry.members.length,
      liveFrom,
      effectiveStart: cache?.effectiveStart ?? null,
      points: rebased,
      windowReturn: rebased.length >= 2 ? rebased[rebased.length - 1].value / 100 - 1 : null,
      stats: points.length > 0 ? computePerformanceStats(points, { returnType, liveFrom }) : null,
      provenance: provenanceOf(cache, market),
    };
  });

  const overlaps: IndexComparison["overlaps"] = [];
  for (let a = 0; a < loaded.length; a += 1) {
    for (let b = a + 1; b < loaded.length; b += 1) {
      const theirs = loaded[b].weights;
      overlaps.push({
        a: loaded[a].index.slug,
        b: loaded[b].index.slug,
        overlap: weightOverlap(loaded[a].weights, theirs),
        sharedConstituents: Object.keys(loaded[a].weights).filter(
          (id) => loaded[a].weights[id] > 0 && theirs[id] > 0,
        ).length,
      });
    }
  }

  const dates = compared.flatMap((entry) => entry.points[entry.points.length - 1]?.date ?? []);
  return {
    period,
    returnType,
    commonStart,
    asOf: dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null,
    indices: compared,
    overlaps,
    notFound,
  };
}

/* -------------------------------------- csv ------------------------------------ */

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  // A leading formula character would be executed by spreadsheet software.
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

/**
 * `# ` note lines above the header row, which most spreadsheet tools skip or show as notes. Each
 * line goes through `csvCell` like any other value: it stays one cell whatever a user-supplied
 * name contains (quoted when it holds a comma or a quote), and a cell starting with `# ` can
 * never be read as a formula. The fixed wording avoids commas so ordinary files stay unquoted.
 */
function csvNotes(lines: readonly string[]): string {
  return lines.map((line) => `${csvCell(`# ${line.replace(/[\r\n]+/g, " ")}`)}\r\n`).join("");
}

function toCsv(
  notes: readonly string[],
  header: string[],
  rows: (string | number | null | undefined)[][],
): string {
  const table = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  return `${csvNotes(notes)}${table}\r\n`;
}

function percent(fraction: number | null): number | null {
  return fraction === null ? null : Math.round(fraction * 1e6) / 1e4;
}

const CSV_DISCLAIMER =
  "A user-created thematic basket for tracking ideas: not a fund or an investable product and not investment advice.";

function csvSourceNote(provenance: { source: string; isDemo: boolean }): string {
  return `Data source: ${provenance.source}${provenance.isDemo ? " (DEMO DATA: simulated prices for illustration - not real market data)" : ""}`;
}

/**
 * A CSV export of an index: its `constituents` table or its daily `values`. Every row names the
 * data source and says whether it is demo data, and each value is marked backtest or live, so an
 * exported file cannot be mistaken for something it is not. `null` when the viewer may not see it.
 *
 * While an edited version waits for its effective date, the constituents file lists the version
 * in force (the one the index is calculated with: its targets next to its drifted weights) and a
 * note names the date the new composition applies from. Targets and current weights in one row
 * therefore always belong to the same version.
 */
export async function getIndexCsv(
  slug: string,
  viewer: Viewer,
  kind: IndexCsvKind,
): Promise<IndexCsv | null> {
  await requestTime();
  if (kind === "constituents") {
    const detail = await getIndexDetail(slug, viewer);
    if (!detail) return null;
    const { source, isDemo } = detail.provenance;
    const asOf = detail.performance?.asOf ?? null;
    const stamp = asOf ?? toISODate(new Date());
    const rows = detail.inForce?.constituents ?? detail.constituents;
    const drifted = rows.some((row) => row.currentWeight !== null);
    const notes = [
      `${detail.name}: companies and weights${asOf ? ` (as of ${asOf})` : ""}`,
      csvSourceNote(detail.provenance),
      "change_1d_pct is the latest one-day price change; price and market_cap are in each company's trading currency (price_currency).",
      drifted
        ? `target_weight_pct is the weight the method assigns at each rebalance; current_weight_pct is where prices have moved it since${asOf ? ` (as of ${asOf})` : ""}.`
        : "target_weight_pct is the weight the method assigns at each rebalance; current_weight_pct is empty until the composition has been calculated.",
      ...(detail.inForce
        ? [
            `These are the companies and weights the index is calculated with today (in force since ${detail.inForce.effectiveFrom}). A new composition of ${detail.constituents.length} companies takes effect on ${detail.compositionEffectiveFrom}.`,
          ]
        : detail.compositionPending
          ? [`This composition takes effect on ${detail.compositionEffectiveFrom}.`]
          : []),
      CSV_DISCLAIMER,
    ];
    return {
      filename: `${detail.slug}-constituents-${stamp}.csv`,
      content: toCsv(
        notes,
        [
          "company",
          "ticker",
          "exchange",
          "symbol",
          "sector",
          "industry",
          "country",
          "target_weight_pct",
          "current_weight_pct",
          "price",
          "price_currency",
          "change_1d_pct",
          "market_cap",
          "prices_as_of",
          "rationale",
          "data_source",
          "demo_data",
        ],
        rows.map((row) => [
          row.company.name,
          row.ticker,
          row.exchange.code,
          row.symbol,
          row.sector,
          row.industry,
          row.countryName,
          percent(row.targetWeight),
          percent(row.currentWeight),
          // Finer than any quoted tick; drops the float noise of the adjustment arithmetic.
          row.price === null ? null : Math.round(row.price * 1e4) / 1e4,
          row.currency,
          percent(row.change1d),
          // Shares x price carries floating-point noise far below one currency unit.
          row.marketCap === null ? null : Math.round(row.marketCap),
          row.priceAsOf,
          row.rationale,
          source,
          isDemo ? "yes" : "no",
        ]),
      ),
    };
  }

  const index = await findVisibleIndexBySlug(slug, viewer);
  if (!index) return null;
  await refreshQuietly(index.id);
  const [cache] = await db
    .select({
      asOf: indexStats.asOf,
      effectiveStart: indexStats.effectiveStart,
      dataSource: indexStats.dataSource,
      isDemo: indexStats.isDemo,
    })
    .from(indexStats)
    .where(eq(indexStats.indexId, index.id))
    .limit(1);
  const points = hasFigures(cache) ? await loadPoints(index.id) : [];
  const provenance = provenanceOf(cache, getMarketData());
  const stamp = points[points.length - 1]?.date ?? toISODate(new Date());
  return {
    filename: `${index.slug}-values-${stamp}.csv`,
    content: toCsv(
      [
        `${index.name}: daily index values${points.length > 0 ? ` (as of ${stamp})` : ""}`,
        csvSourceNote(provenance),
        `price_return_level = price return (price changes only); total_return_level = total return (dividends reinvested). Base value ${index.baseValue} on the start date.`,
        "Rows marked track_record=backtest are a hypothetical backtest from before the index was published.",
        CSV_DISCLAIMER,
      ],
      [
        "date",
        "price_return_level",
        "total_return_level",
        "track_record",
        "currency",
        "data_source",
        "demo_data",
      ],
      points.map((point) => [
        point.date,
        point.pr,
        point.tr,
        point.isBacktest ? "backtest" : "live",
        index.currency,
        provenance.source,
        provenance.isDemo ? "yes" : "no",
      ]),
    ),
  };
}

/* -------------------------------------- edit ----------------------------------- */

/**
 * The builder's payload for an index the user owns (draft or published): every editable field
 * and the current composition. `null` for anyone but the owner.
 */
export async function getIndexForEdit(slug: string, userId: string): Promise<IndexEditData | null> {
  await requestTime();
  const index = await findVisibleIndexBySlug(slug, { id: userId });
  if (!index || index.ownerId !== userId) return null;
  const versions = await loadIndexVersions(index.id);
  const current = currentVersionOf(index, versions);
  const members = current?.constituents ?? [];
  const [items, forkedFrom] = await Promise.all([
    getSecuritiesByIds(members.map((member) => member.securityId)),
    loadAttribution(index.forkedFromId, { id: userId }),
  ]);
  const securities = new Map(items.map((item) => [item.id, item]));
  return {
    id: index.id,
    slug: index.slug,
    status: index.status,
    visibility: index.visibility,
    name: index.name,
    tagline: index.tagline,
    thesis: index.thesis,
    category: index.categoryChosen ? index.category : null,
    tags: index.tags,
    icon: index.icon,
    color: index.color,
    weightingMethod: current?.weightingMethod ?? "equal",
    rebalanceFrequency: current?.rebalanceFrequency ?? "quarterly",
    startDate: index.startDate,
    currency: index.currency,
    benchmarkId: index.benchmarkId,
    defaultReturnType: index.defaultReturnType,
    eligibility: index.eligibility,
    constituents: members.flatMap((member) => {
      const item = securities.get(member.securityId);
      if (!item) return [];
      return [
        {
          securityId: item.id,
          symbol: item.symbol,
          ticker: item.ticker,
          name: item.company.name,
          logoUrl: item.company.logoUrl,
          exchangeCode: item.exchange.code,
          mic: item.mic,
          sector: item.company.sector,
          country: item.company.country,
          currency: item.currency,
          isSelectable: isSelectableForIndex(item),
          targetWeight: member.targetWeight,
          rationale: member.rationale ?? "",
          evidence: member.evidence,
        },
      ];
    }),
    publishedAt: index.publishedAt,
    versionCount: Math.max(versions.length, 1),
    forkedFrom,
  };
}
