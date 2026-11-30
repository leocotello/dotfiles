/**
 * Computes an index from its versions and the market data, and keeps the result cached in
 * `index_values` (the daily series) and `index_stats` (summary figures, exposures, audit log).
 *
 * The cache is a pure function of the index's specification and the provider's data, so it is
 * always rebuilt as a whole: one atomic write replaces the series and the statistics together.
 * Whether it is current is decided by a hash of the specification (`specHash`) and, for the demo
 * provider, by the latest trading date.
 */

import "server-only";

import { createHash } from "node:crypto";

import { and, asc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";

import {
  db,
  indexConstituents,
  indexStats,
  indexValues,
  indexVersions,
  indices,
  type Index,
  type IndexConstituent,
  type IndexStats,
  type IndexVersion,
  type NewIndexStats,
  type NewIndexValue,
} from "@/lib/db";
import type { IndexEventRecord } from "@/lib/db/schema";
import { countryName } from "@/lib/domain/countries";
import { BASE_INDEX_VALUE } from "@/lib/domain/methodology";
import {
  computeExposure,
  computeIndexSeries,
  computePerformanceStats,
  describeMethodology,
  downsample,
  equalWeights,
  isBacktestDate,
  marketCapWeights,
  normalizeWeights,
  slicePeriod,
  type CompositionSegment,
  type IndexPoint,
  type IndexSeriesResult,
  type IndexSpec,
  type ISODate,
  type WeightMap,
} from "@/lib/engine";
import {
  getMarketData,
  getSecuritiesByIds,
  isSelectableForIndex,
  toSecurityRef,
  type MarketDataService,
  type SecurityListItem,
} from "@/lib/market";
import { addDays, parseISODate, toISODate } from "@/lib/utils/dates";

import { requestTime } from "./request-time";
import { fieldErrorsFrom, indexPreviewSchema, MIN_PUBLISH_CONSTITUENTS } from "./schemas";
import type {
  IndexComputeResult,
  IndexExposures,
  IndexPreview,
  MutationResult,
  RefreshReport,
} from "./types";
import { isForeignKeyViolation, writeBatch } from "./write-lock";

/**
 * Bump when a change to the engine or to this file alters what is cached (values, statistics, or
 * the wording of warnings and events): every cache goes stale and is rebuilt.
 */
const CALCULATION_VERSION = 2;

const SPARKLINE_POINTS = 40;
/** Rows per INSERT; five bound values each, well below SQLite's variable limit. */
const VALUE_ROWS_PER_INSERT = 500;
/** Daily points returned by a preview before thinning kicks in. */
const PREVIEW_MAX_POINTS = 520;
/** Calendar days of prices fetched to read the latest market capitalisations. */
const MARKET_CAP_LOOKBACK_DAYS = 14;
/**
 * Calendar days of prices fetched before the start date. Exchanges close on different days: a
 * constituent whose market is shut on the start date is valued at its previous close (the engine
 * forward-fills), which needs that close. Without it the constituent would count as not listed
 * yet and stay out of the index until the next rebalance. Ten days cover the longest ordinary
 * closure (the engine's `ORDINARY_CLOSURE_DAYS`).
 */
const PRICE_LEAD_DAYS = 10;

export type VersionWithConstituents = IndexVersion & { constituents: IndexConstituent[] };

/* ------------------------------------ loading ---------------------------------- */

/** Every version of an index (ascending by version number) with its constituents in display order. */
export async function loadIndexVersions(indexId: string): Promise<VersionWithConstituents[]> {
  const versions = await db
    .select()
    .from(indexVersions)
    .where(eq(indexVersions.indexId, indexId))
    .orderBy(asc(indexVersions.version));
  if (versions.length === 0) return [];
  const members = await db
    .select()
    .from(indexConstituents)
    .where(
      inArray(
        indexConstituents.versionId,
        versions.map((version) => version.id),
      ),
    )
    .orderBy(asc(indexConstituents.position), asc(indexConstituents.securityId));
  const byVersion = new Map<string, IndexConstituent[]>();
  for (const member of members) {
    const list = byVersion.get(member.versionId);
    if (list) list.push(member);
    else byVersion.set(member.versionId, [member]);
  }
  return versions.map((version) => ({ ...version, constituents: byVersion.get(version.id) ?? [] }));
}

/* -------------------------------- specification -------------------------------- */

/**
 * The live inception of an index: its publish date in UTC. Values dated before it are a
 * hypothetical backtest. `null` for a draft, whose whole series is a backtest.
 */
export function liveFromOf(index: Pick<Index, "status" | "publishedAt">): ISODate | null {
  return index.status === "published" && index.publishedAt ? toISODate(index.publishedAt) : null;
}

/**
 * The versions that take part in the calculation, in the order they take effect. A later version
 * replaces any earlier one that would start on the same date or after it, and versions without
 * members are left out, so the result is strictly ascending by `effectiveFrom`.
 */
export function versionsInForce(
  versions: readonly VersionWithConstituents[],
): VersionWithConstituents[] {
  const ordered = [...versions]
    .filter((version) => version.constituents.length > 0)
    .sort((a, b) => a.version - b.version);
  const inForce: VersionWithConstituents[] = [];
  for (const version of ordered) {
    while (
      inForce.length > 0 &&
      inForce[inForce.length - 1].effectiveFrom >= version.effectiveFrom
    ) {
      inForce.pop();
    }
    inForce.push(version);
  }
  return inForce;
}

/** The engine's description of an index: one composition segment per version in force. */
export function buildIndexSpec(
  index: Pick<Index, "baseValue" | "startDate" | "currency" | "status" | "publishedAt">,
  versions: readonly VersionWithConstituents[],
): IndexSpec {
  const segments: CompositionSegment[] = versionsInForce(versions).map((version) => ({
    effectiveFrom: version.effectiveFrom,
    method: version.weightingMethod,
    rebalance: version.rebalanceFrequency,
    members: version.constituents.map((member) => ({
      id: member.securityId,
      targetWeight: member.targetWeight,
    })),
  }));
  return {
    baseValue: index.baseValue,
    startDate: index.startDate,
    currency: index.currency,
    segments,
    liveFrom: liveFromOf(index),
  };
}

/**
 * Identifies everything the cached values depend on apart from the prices themselves. Target
 * weights only count for custom weighting (the other methods derive their own), and the order of
 * members does not count at all.
 */
export function specHashOf(spec: IndexSpec, providerId: string): string {
  const payload = JSON.stringify({
    v: CALCULATION_VERSION,
    provider: providerId,
    baseValue: spec.baseValue,
    startDate: spec.startDate,
    currency: spec.currency,
    liveFrom: spec.liveFrom ?? null,
    segments: spec.segments.map((segment) => [
      segment.effectiveFrom,
      segment.method,
      segment.rebalance,
      segment.members
        .map((member) => [
          member.id,
          segment.method === "custom" ? (member.targetWeight ?? null) : null,
        ])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    ]),
  });
  return createHash("sha256").update(payload).digest("hex").slice(0, 32);
}

/* ---------------------------------- engine run --------------------------------- */

const EMPTY_RESULT: IndexSeriesResult = {
  points: [],
  effectiveStart: null,
  events: [],
  currentWeights: {},
  warnings: [],
};

interface EngineRun {
  result: IndexSeriesResult;
  securities: Map<string, SecurityListItem>;
}

/** How a constituent is named in warnings and in the event log: "Apple (AAPL)". */
export function constituentLabel(item: Pick<SecurityListItem, "ticker" | "company">): string {
  return `${item.company.name} (${item.ticker})`;
}

async function runEngine(
  spec: IndexSpec,
  market: MarketDataService,
  latest: ISODate,
): Promise<EngineRun> {
  const ids = [
    ...new Set(spec.segments.flatMap((segment) => segment.members.map((member) => member.id))),
  ];
  const items = await getSecuritiesByIds(ids);
  const securities = new Map(items.map((item) => [item.id, item]));
  if (spec.segments.length === 0 || spec.startDate > latest) {
    return { result: EMPTY_RESULT, securities };
  }
  const series = await market.getConstituentSeries(
    items.map(toSecurityRef),
    { from: addDays(spec.startDate, -PRICE_LEAD_DAYS), to: latest },
    spec.currency,
  );
  // The engine quotes this label in its warnings and events; without it they would show raw ids.
  const labelled = series.map((entry) => {
    const item = securities.get(entry.id);
    return item ? { ...entry, label: constituentLabel(item) } : entry;
  });
  return { result: computeIndexSeries({ ...spec, endDate: latest }, labelled), securities };
}

/**
 * The weights to show for a composition: the engine's drifted weights when they belong to exactly
 * these members (the composition is in force and has been computed), otherwise the target weights.
 */
export function compositionWeights(
  members: readonly Pick<IndexConstituent, "securityId" | "targetWeight">[],
  engineWeights: Readonly<Record<string, number>>,
): { weights: WeightMap; inForce: boolean } {
  const keys = Object.keys(engineWeights);
  const total = keys.reduce((sum, key) => sum + engineWeights[key], 0);
  const inForce =
    members.length > 0 &&
    keys.length === members.length &&
    total > 0 &&
    members.every((member) =>
      Object.prototype.hasOwnProperty.call(engineWeights, member.securityId),
    );
  if (inForce) return { weights: { ...engineWeights }, inForce };
  const targets: WeightMap = {};
  for (const member of members) targets[member.securityId] = member.targetWeight;
  return { weights: normalizeWeights(targets), inForce };
}

/** Sector, country and per-company breakdowns of a set of weights. */
export function exposuresOf(
  weights: WeightMap,
  securities: ReadonlyMap<string, SecurityListItem>,
): IndexExposures {
  return {
    sector: computeExposure(weights, (id) => securities.get(id)?.company.sector),
    country: computeExposure(weights, (id) => securities.get(id)?.company.country, {
      labelFor: countryName,
    }),
    company: computeExposure(weights, (id) => id, {
      labelFor: (id) => securities.get(id)?.company.name ?? id,
    }),
  };
}

function toEventRecords(result: IndexSeriesResult): IndexEventRecord[] {
  return result.events.map(({ date, type, note }) =>
    note === undefined ? { date, type } : { date, type, note },
  );
}

/**
 * Market-cap weights (summing to 1) as of the latest prices, with every capitalisation converted
 * into `currency`. A security without a share count or a price gets an equal-weight share.
 */
export async function marketCapTargets(
  items: readonly SecurityListItem[],
  currency: string,
  market: MarketDataService = getMarketData(),
): Promise<WeightMap> {
  if (items.length === 0) return {};
  const latest = await market.latestTradingDate();
  const series = await market.getConstituentSeries(
    items.map(toSecurityRef),
    { from: addDays(latest, -MARKET_CAP_LOOKBACK_DAYS), to: latest },
    currency,
  );
  const caps: Record<string, number | null> = {};
  for (const entry of series) {
    const last = entry.prices[entry.prices.length - 1];
    let rate: number | null = entry.currency === currency ? 1 : null;
    if (rate === null && last) {
      for (const point of entry.fx ?? []) {
        if (point.date > last.date) break;
        rate = point.rate;
      }
    }
    caps[entry.id] =
      last && rate !== null && entry.sharesOutstanding != null
        ? entry.sharesOutstanding * last.close * rate
        : null;
  }
  return marketCapWeights(caps);
}

/* ------------------------------------ writing ---------------------------------- */

interface CacheInputs {
  index: Index;
  currentVersion: VersionWithConstituents | undefined;
  spec: IndexSpec;
  specHash: string;
  run: EngineRun;
  market: MarketDataService;
  latest: ISODate;
  now: Date;
}

function buildStatsRow(inputs: CacheInputs): NewIndexStats {
  const { index, currentVersion, spec, specHash, run, market, latest, now } = inputs;
  const { result, securities } = run;
  const members = currentVersion?.constituents ?? [];
  const { weights } = compositionWeights(members, result.currentWeights);
  const exposures = exposuresOf(weights, securities);
  const shared = {
    indexId: index.id,
    constituentsCount: members.length,
    sectorWeights: exposures.sector,
    countryWeights: exposures.country,
    currentWeights: result.currentWeights,
    warnings: result.warnings,
    events: toEventRecords(result),
    dataSource: market.info.name,
    isDemo: market.info.isDemo,
    computedAt: now,
    specHash,
  };

  if (result.points.length === 0) {
    // Nothing could be computed. The row only records that the check was made (see the schema):
    // `effectiveStart: null` marks it as "no track record", and no figure of it is ever shown.
    return {
      ...shared,
      asOf: latest,
      value: index.baseValue,
      effectiveStart: null,
      sparkline: [],
    };
  }

  const total = computePerformanceStats(result.points, {
    returnType: "total",
    liveFrom: spec.liveFrom,
  });
  const price = computePerformanceStats(result.points, {
    returnType: "price",
    liveFrom: spec.liveFrom,
  });
  return {
    ...shared,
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
    effectiveStart: result.effectiveStart ?? result.points[0].date,
    sparkline: downsample(
      slicePeriod(result.points, "1Y").map((point) => point.tr),
      SPARKLINE_POINTS,
    ),
  };
}

/** Every nullable figure, so a recomputation never leaves a value of the previous run behind. */
const CLEARED_FIGURES = {
  change1d: null,
  ret1w: null,
  ret1m: null,
  ret3m: null,
  ret6m: null,
  retYtd: null,
  ret1y: null,
  ret5y: null,
  retAll: null,
  prRetAll: null,
  liveReturn: null,
  volatility: null,
  maxDrawdown: null,
  effectiveStart: null,
} satisfies Partial<NewIndexStats>;

async function writeCache(inputs: CacheInputs): Promise<void> {
  const { index, spec, run } = inputs;
  const values: NewIndexValue[] = run.result.points.map((point) => ({
    indexId: index.id,
    date: point.date,
    pr: point.pr,
    tr: point.tr,
    isBacktest: isBacktestDate(point.date, spec.liveFrom),
  }));
  const row: NewIndexStats = { ...CLEARED_FIGURES, ...buildStatsRow(inputs) };
  const update: Partial<NewIndexStats> = { ...row };
  delete update.indexId;

  const inserts = [];
  for (let start = 0; start < values.length; start += VALUE_ROWS_PER_INSERT) {
    inserts.push(db.insert(indexValues).values(values.slice(start, start + VALUE_ROWS_PER_INSERT)));
  }
  await writeBatch([
    db.delete(indexValues).where(eq(indexValues.indexId, index.id)),
    ...inserts,
    db
      .insert(indexStats)
      .values(row)
      .onConflictDoUpdate({ target: indexStats.indexId, set: update }),
  ]);
}

async function clearCache(indexId: string): Promise<void> {
  await writeBatch([
    db.delete(indexValues).where(eq(indexValues.indexId, indexId)),
    db.delete(indexStats).where(eq(indexStats.indexId, indexId)),
  ]);
}

/* ----------------------------------- freshness --------------------------------- */

type CacheState = Pick<IndexStats, "specHash" | "asOf" | "computedAt" | "effectiveStart">;

/** First instant (epoch ms) at which the bar of trading date `date` can be complete everywhere. */
function dayAfterMs(date: ISODate): number {
  return parseISODate(addDays(date, 1)).getTime();
}

/**
 * Whether a cache row is still current. The specification must match; for the demo provider the
 * series must also reach the latest trading date, unless it was already computed after that date
 * was complete (then the constituents simply have no price for it and recomputing changes nothing).
 */
function isCurrent(
  cache: CacheState | undefined,
  specHash: string,
  latest: ISODate,
  isDemo: boolean,
): cache is CacheState {
  if (!cache || cache.specHash !== specHash) return false;
  if (!isDemo || cache.asOf >= latest) return true;
  return cache.computedAt.getTime() >= dayAfterMs(latest);
}

const CHAINS_KEY = Symbol.for("indexator.indices.computeChains");
type ChainStore = Record<symbol, Map<string, Promise<unknown>> | undefined>;

/** Runs the tasks of one index one after another, so two requests never compute it at once. */
function serialized<T>(indexId: string, task: () => Promise<T>): Promise<T> {
  const store = globalThis as unknown as ChainStore;
  const chains = (store[CHAINS_KEY] ??= new Map());
  const run = (chains.get(indexId) ?? Promise.resolve()).then(task);
  const tail = run.catch(() => undefined);
  chains.set(indexId, tail);
  void tail.then(() => {
    if (chains.get(indexId) === tail) chains.delete(indexId);
  });
  return run;
}

async function loadState(indexId: string) {
  const [index] = await db.select().from(indices).where(eq(indices.id, indexId)).limit(1);
  if (!index) return null;
  const versions = await loadIndexVersions(indexId);
  return { index, versions };
}

async function refresh(indexId: string, force: boolean): Promise<IndexComputeResult> {
  await requestTime();
  return serialized(indexId, async () => {
    const market = getMarketData();
    // The specification can change while the engine runs (an edit in another process); when it
    // did, the cache just written is already stale and is rebuilt once more.
    for (let attempt = 0; ; attempt += 1) {
      const state = await loadState(indexId);
      if (!state) return { indexId, status: "missing", asOf: null, points: 0 };
      const { index, versions } = state;
      const [cache] = await db
        .select({
          specHash: indexStats.specHash,
          asOf: indexStats.asOf,
          computedAt: indexStats.computedAt,
          effectiveStart: indexStats.effectiveStart,
        })
        .from(indexStats)
        .where(eq(indexStats.indexId, indexId))
        .limit(1);

      const spec = buildIndexSpec(index, versions);
      if (spec.segments.length === 0) {
        if (cache) await clearCache(indexId);
        return { indexId, status: "no_data", asOf: null, points: 0 };
      }

      const now = new Date();
      const latest = await market.latestTradingDate(now);
      const specHash = specHashOf(spec, market.info.id);
      const mustCompute = force && attempt === 0;
      if (!mustCompute && isCurrent(cache, specHash, latest, market.info.isDemo)) {
        return {
          indexId,
          status: attempt > 0 ? "computed" : "fresh",
          asOf: cache.effectiveStart ? cache.asOf : null,
          points: 0,
        };
      }

      const run = await runEngine(spec, market, latest);
      const currentVersion =
        versions.find((version) => version.id === index.currentVersionId) ??
        versions[versions.length - 1];
      try {
        await writeCache({ index, currentVersion, spec, specHash, run, market, latest, now });
      } catch (error) {
        // The index was deleted while it was being computed.
        if (isForeignKeyViolation(error)) {
          return { indexId, status: "missing", asOf: null, points: 0 };
        }
        throw error;
      }

      const after = await loadState(indexId);
      if (!after) return { indexId, status: "missing", asOf: null, points: 0 };
      const unchanged =
        specHashOf(buildIndexSpec(after.index, after.versions), market.info.id) === specHash;
      if (unchanged || attempt >= 1) {
        const { points } = run.result;
        return {
          indexId,
          status: points.length > 0 ? "computed" : "no_data",
          asOf: points.length > 0 ? points[points.length - 1].date : null,
          points: points.length,
        };
      }
    }
  });
}

/**
 * Recomputes an index from scratch and replaces its cached series and statistics in one atomic
 * write. Safe to call concurrently: calls for the same index run one after another.
 */
export function computeIndex(indexId: string): Promise<IndexComputeResult> {
  return refresh(indexId, true);
}

/**
 * Recomputes an index only when its cache is missing or out of date: the specification changed,
 * or (demo provider) a newer trading date is available. Cheap when nothing has to be done.
 */
export function ensureIndexFresh(indexId: string): Promise<IndexComputeResult> {
  return refresh(indexId, false);
}

function tally(report: RefreshReport, result: IndexComputeResult): void {
  if (result.status === "computed") report.computed += 1;
  else if (result.status === "fresh") report.fresh += 1;
  else if (result.status === "no_data") report.noData += 1;
}

async function refreshMany(ids: readonly string[], force: boolean): Promise<RefreshReport> {
  const report: RefreshReport = { total: ids.length, computed: 0, fresh: 0, noData: 0, failed: [] };
  // One at a time: the engine is CPU-bound and SQLite has a single writer.
  for (const indexId of ids) {
    try {
      tally(report, await refresh(indexId, force));
    } catch (error) {
      console.error(`[indices] Could not compute index ${indexId}:`, error);
      report.failed.push({
        indexId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return report;
}

/**
 * Recomputes every published index (and every draft that already has a cache). For the scheduled
 * refresh, after new market data has been loaded. `onlyStale` skips caches that are current.
 */
export async function refreshAllIndices(
  options: { onlyStale?: boolean } = {},
): Promise<RefreshReport> {
  await requestTime();
  const rows = await db
    .select({ id: indices.id })
    .from(indices)
    .leftJoin(indexStats, eq(indexStats.indexId, indices.id))
    .where(or(eq(indices.status, "published"), sql`${indexStats.indexId} is not null`))
    .orderBy(asc(indices.id));
  return refreshMany(
    rows.map((row) => row.id),
    !options.onlyStale,
  );
}

const DAILY_PASS_KEY = Symbol.for("indexator.indices.dailyPass");
type DailyPassStore = Record<symbol, { date: ISODate; done: Promise<void> } | undefined>;

/**
 * Brings the cached figures of all published indices up to the latest trading date, once per
 * trading date and process. Only the demo provider needs it: its data advances with the clock and
 * no scheduled refresh runs for it. List queries await it so rankings and cards never mix dates.
 */
export async function ensureListedIndicesFresh(): Promise<void> {
  await requestTime();
  const market = getMarketData();
  if (!market.info.isDemo) return;
  const latest = await market.latestTradingDate(new Date());
  const store = globalThis as unknown as DailyPassStore;
  const running = store[DAILY_PASS_KEY];
  if (running?.date === latest) return running.done;

  const done = (async () => {
    const stale = await db
      .select({ id: indices.id })
      .from(indices)
      .leftJoin(indexStats, eq(indexStats.indexId, indices.id))
      .where(
        and(
          eq(indices.status, "published"),
          or(
            isNull(indexStats.indexId),
            and(
              lt(indexStats.asOf, latest),
              lt(indexStats.computedAt, new Date(dayAfterMs(latest))),
            ),
          ),
        ),
      )
      .orderBy(asc(indices.id));
    await refreshMany(
      stale.map((row) => row.id),
      false,
    );
  })();
  store[DAILY_PASS_KEY] = { date: latest, done };
  try {
    await done;
  } catch (error) {
    if (store[DAILY_PASS_KEY]?.done === done) store[DAILY_PASS_KEY] = undefined;
    throw error;
  }
}

/* ------------------------------------ preview ---------------------------------- */

/** Keeps the first and last point and an even selection in between. */
function thin(points: readonly IndexPoint[], max: number): IndexPoint[] {
  if (points.length <= max) return [...points];
  const step = (points.length - 1) / (max - 1);
  const picked: IndexPoint[] = [];
  for (let i = 0; i < max; i += 1) picked.push(points[Math.round(i * step)]);
  return picked;
}

/** The latest calendar date a user anywhere may call "today" (UTC+14 is a day ahead of UTC). */
export function latestAllowedStartDate(now: Date): ISODate {
  return addDays(toISODate(now), 1);
}

/**
 * The message for constituents that cannot be part of an index, or `null` when all can. Ids in
 * `retained` only have to exist: they are already held, and a member that was delisted since
 * stays until its creator removes it.
 */
export function unselectableProblem(
  ids: readonly string[],
  found: readonly SecurityListItem[],
  retained: ReadonlySet<string> = new Set(),
): string | null {
  const byId = new Map(found.map((item) => [item.id, item]));
  if (ids.some((id) => !byId.has(id))) {
    return "One of the selected companies no longer exists. Remove it and try again.";
  }
  const blocked = found.filter((item) => !retained.has(item.id) && !isSelectableForIndex(item));
  if (blocked.length === 0) return null;
  const names = blocked.map((item) => item.ticker).join(", ");
  return blocked.some((item) => item.type !== "common")
    ? `Only common stock can be part of an index. Remove: ${names}.`
    : `No longer listed, so it cannot be added: ${names}.`;
}

/**
 * Calculates an unsaved index for the builder: series, statistics, events, warnings, exposures
 * and the methodology text. Reads market data, writes nothing. When there is not enough data the
 * result says so (`hasTrackRecord: false` with a reason); a series is never made up.
 */
export async function previewIndex(
  input: unknown,
): Promise<MutationResult<{ preview: IndexPreview }>> {
  const parsed = indexPreviewSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "invalid",
      error: "Please check the highlighted fields.",
      fieldErrors: fieldErrorsFrom(parsed.error),
    };
  }
  const draft = parsed.data;
  await requestTime();
  const ids = draft.constituents.map((item) => item.securityId);
  const items = await getSecuritiesByIds(ids);
  const problem = unselectableProblem(ids, items);
  if (problem) {
    return { ok: false, code: "invalid", error: problem, fieldErrors: { constituents: [problem] } };
  }
  const now = new Date();
  if (draft.startDate > latestAllowedStartDate(now)) {
    const message = "The start date cannot be in the future.";
    return { ok: false, code: "invalid", error: message, fieldErrors: { startDate: [message] } };
  }

  const market = getMarketData();
  const latest = await market.latestTradingDate(now);
  const securities = new Map(items.map((item) => [item.id, item]));

  let targets: WeightMap;
  if (draft.weightingMethod === "custom") {
    targets = normalizeWeights(
      Object.fromEntries(
        draft.constituents.map((item) => [item.securityId, item.targetWeight ?? 0]),
      ),
    );
  } else if (draft.weightingMethod === "market_cap") {
    targets = await marketCapTargets(items, draft.currency, market);
  } else {
    targets = equalWeights(ids);
  }
  const members = ids.map((id) => ({ securityId: id, targetWeight: targets[id] ?? 0 }));

  const spec: IndexSpec = {
    baseValue: BASE_INDEX_VALUE,
    startDate: draft.startDate,
    currency: draft.currency,
    segments: [
      {
        effectiveFrom: draft.startDate,
        method: draft.weightingMethod,
        rebalance: draft.rebalanceFrequency,
        members: members.map((member) => ({
          id: member.securityId,
          targetWeight: member.targetWeight,
        })),
      },
    ],
    liveFrom: null,
  };

  const enoughMembers = ids.length >= MIN_PUBLISH_CONSTITUENTS;
  const { result } = enoughMembers
    ? await runEngine(spec, market, latest)
    : { result: EMPTY_RESULT };
  const { points } = result;
  const hasTrackRecord = points.length >= 2;

  let trackRecordReason: string | null = null;
  if (!enoughMembers) {
    trackRecordReason = `Add at least ${MIN_PUBLISH_CONSTITUENTS} companies to calculate a backtest.`;
  } else if (points.length === 0) {
    trackRecordReason =
      draft.startDate > latest
        ? `No verified track record yet: the index starts on ${draft.startDate} and the latest available prices are from ${latest}.`
        : `No verified track record yet: none of the selected companies has price data between ${draft.startDate} and ${latest}.`;
  } else if (!hasTrackRecord) {
    trackRecordReason = `No verified track record yet: prices are available for a single day (${points[0].date}), so no return can be calculated.`;
  }

  const { weights, inForce } = compositionWeights(members, result.currentWeights);
  const asOf = points.length > 0 ? points[points.length - 1].date : null;
  const preview: IndexPreview = {
    hasTrackRecord,
    trackRecordReason,
    points: hasTrackRecord ? thin(points, PREVIEW_MAX_POINTS) : [],
    effectiveStart: result.effectiveStart,
    asOf,
    stats: hasTrackRecord
      ? {
          total: computePerformanceStats(points, { returnType: "total", liveFrom: null }),
          price: computePerformanceStats(points, { returnType: "price", liveFrom: null }),
        }
      : null,
    events: toEventRecords(result),
    warnings: result.warnings,
    constituents: items.map((item) => ({
      securityId: item.id,
      symbol: item.symbol,
      ticker: item.ticker,
      name: item.company.name,
      targetWeight: targets[item.id] ?? 0,
      currentWeight: inForce && hasTrackRecord ? (weights[item.id] ?? 0) : null,
    })),
    exposures: exposuresOf(weights, securities),
    methodology: describeMethodology({
      name: draft.name || undefined,
      baseValue: BASE_INDEX_VALUE,
      currency: draft.currency,
      startDate: draft.startDate,
      effectiveStart: result.effectiveStart,
      method: draft.weightingMethod,
      rebalance: draft.rebalanceFrequency,
      constituentCount: ids.length,
      constituentCurrencies: items.map((item) => item.currency),
      liveFrom: null,
      versionCount: 1,
      defaultReturnType: draft.defaultReturnType,
      adjustedPrices: market.info.capabilities.adjustedPrices,
      isDemoData: market.info.isDemo,
      dataSource: market.info.name,
      warnings: result.warnings,
    }),
    provenance: market.provenance(asOf),
  };
  return { ok: true, preview };
}
