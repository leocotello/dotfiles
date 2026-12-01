/**
 * Index cards: the list queries behind Home, Explore, the library, profiles and company pages.
 *
 * One SQL statement per page of cards. Filtering, ranking and paging happen in the database;
 * every query includes the visibility rule of `./access`, so a private index or a draft can only
 * ever appear in its owner's own lists.
 */

import "server-only";

import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  notInArray,
  sql,
  type AnyColumn,
  type SQL,
} from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

import {
  comments,
  companies,
  db,
  indexConstituents,
  indexFollows,
  indexLikes,
  indexSaves,
  indexStats,
  indexViews,
  indices,
  securities,
  users,
} from "@/lib/db";
import type { PeriodKey } from "@/lib/engine";
import { getMarketData, type ProviderInfo } from "@/lib/market";
import { addDays, toISODate } from "@/lib/utils/dates";

import { normalizeSlug, publiclyVisible, visibleToViewer } from "./access";
import { ensureIndexFresh, ensureListedIndicesFresh, liveFromOf } from "./compute";
import { requestTime } from "./request-time";
import { DEFAULT_CARD_LIMIT, DEFAULT_CARD_PERIOD, MAX_CARD_LIMIT } from "./schemas";
import type {
  CardListOptions,
  FollowedIndicesSummary,
  IndexCardData,
  IndexCardPage,
  IndexListFacets,
  IndexListQuery,
  IndexListSort,
  SecurityIndexMembership,
  UserIndicesKind,
  Viewer,
} from "./types";

const DAY_MS = 86_400_000;
/** Activity window of the trending ranking. */
const TRENDING_WINDOW_DAYS = 7;
/** Trending score: what one view / like / comment / save / follow is worth. */
const TRENDING_WEIGHTS = { view: 1, like: 2, comment: 3, save: 3, follow: 4 } as const;
const MAX_SEARCH_TERMS = 5;

/* ---------------------------------- expressions -------------------------------- */

const PERIOD_COLUMNS = {
  "1D": indexStats.change1d,
  "1W": indexStats.ret1w,
  "1M": indexStats.ret1m,
  "3M": indexStats.ret3m,
  "6M": indexStats.ret6m,
  YTD: indexStats.retYtd,
  "1Y": indexStats.ret1y,
  "5Y": indexStats.ret5y,
  ALL: indexStats.retAll,
} as const satisfies Record<PeriodKey, unknown>;

const constituentsCount = sql<number>`(select count(*) from ${indexConstituents} where ${indexConstituents.versionId} = ${indices.currentVersionId})`;
const followersCount = sql<number>`(select count(*) from ${indexFollows} where ${indexFollows.indexId} = ${indices.id})`;
const likesCount = sql<number>`(select count(*) from ${indexLikes} where ${indexLikes.indexId} = ${indices.id})`;

/** When the index became listed: its publish time, or its creation time while it is a draft. */
const listedAt = sql<number>`coalesce(${indices.publishedAt}, ${indices.createdAt})`;

type ReactionTable = typeof indexFollows | typeof indexSaves | typeof indexLikes;

function reactedBy(table: ReactionTable, userId: string): SQL {
  return sql`exists (select 1 from ${table} where ${table.indexId} = ${indices.id} and ${table.userId} = ${userId})`;
}

function viewerFlag(table: ReactionTable, viewer: Viewer): SQL<boolean> {
  const expression = viewer ? reactedBy(table, viewer.id) : sql`0`;
  return expression.mapWith((value) => Number(value) === 1) as SQL<boolean>;
}

/** Views, likes, comments, saves and follows of the last week, weighted. */
function trendingScore(now: Date): SQL {
  const since = now.getTime() - TRENDING_WINDOW_DAYS * DAY_MS;
  const sinceDay = addDays(toISODate(now), -TRENDING_WINDOW_DAYS);
  const recent = (table: ReactionTable) =>
    sql`(select count(*) from ${table} where ${table.indexId} = ${indices.id} and ${table.createdAt} >= ${since})`;
  return sql`(
    (select coalesce(sum(${indexViews.count}), 0) from ${indexViews}
      where ${indexViews.indexId} = ${indices.id} and ${indexViews.day} >= ${sinceDay}) * ${TRENDING_WEIGHTS.view}
    + ${recent(indexLikes)} * ${TRENDING_WEIGHTS.like}
    + (select count(*) from ${comments}
      where ${comments.indexId} = ${indices.id} and ${comments.deletedAt} is null
        and ${comments.createdAt} >= ${since}) * ${TRENDING_WEIGHTS.comment}
    + ${recent(indexSaves)} * ${TRENDING_WEIGHTS.save}
    + ${recent(indexFollows)} * ${TRENDING_WEIGHTS.follow}
  )`;
}

/** "Some constituent of the current version satisfies all of `conditions`." */
function hasConstituent(conditions: SQL[]): SQL {
  return sql`exists (
    select 1 from ${indexConstituents}
    inner join ${securities} on ${securities.id} = ${indexConstituents.securityId}
    inner join ${companies} on ${companies.id} = ${securities.companyId}
    where ${indexConstituents.versionId} = ${indices.currentVersionId} and ${and(...conditions)}
  )`;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function contains(column: SQL | AnyColumn, term: string): SQL {
  return sql`lower(${column}) like ${`%${escapeLike(term)}%`} escape '\\'`;
}

function searchTerms(q: string | undefined): string[] {
  return (q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, MAX_SEARCH_TERMS);
}

/** Every term must appear in the name, tagline, tags, category or creator of the index. */
function matchesSearch(terms: string[]): SQL[] {
  return terms.map(
    (term) =>
      sql`(${contains(indices.name, term)}
        or ${contains(indices.tagline, term)}
        or ${contains(indices.tags, term)}
        or ${contains(sql`replace(${indices.category}, '-', ' ')`, term)}
        or ${contains(users.username, term)}
        or ${contains(users.displayName, term)})`,
  );
}

/** 0 = the name starts with the query, 1 = a word of the name does, 2 = any other match. */
function relevanceRank(q: string): SQL {
  const term = escapeLike(q.trim().toLowerCase());
  return sql`case
    when lower(${indices.name}) like ${`${term}%`} escape '\\' then 0
    when lower(${indices.name}) like ${`% ${term}%`} escape '\\' then 1
    else 2 end`;
}

/* ------------------------------------ mapping ---------------------------------- */

function cardSelection(viewer: Viewer, period: PeriodKey) {
  return {
    id: indices.id,
    slug: indices.slug,
    name: indices.name,
    tagline: indices.tagline,
    category: indices.category,
    icon: indices.icon,
    color: indices.color,
    currency: indices.currency,
    visibility: indices.visibility,
    status: indices.status,
    isExample: indices.isExample,
    isEditorPick: indices.isEditorPick,
    publishedAt: indices.publishedAt,
    ownerId: indices.ownerId,
    creatorUsername: users.username,
    creatorDisplayName: users.displayName,
    creatorAvatarColor: users.avatarColor,
    creatorAvatarUrl: users.avatarUrl,
    creatorIsEditorial: users.isEditorial,
    creatorIsSample: users.isSample,
    asOf: indexStats.asOf,
    value: indexStats.value,
    change1d: indexStats.change1d,
    ret1m: indexStats.ret1m,
    retYtd: indexStats.retYtd,
    ret1y: indexStats.ret1y,
    retAll: indexStats.retAll,
    periodReturn: PERIOD_COLUMNS[period],
    effectiveStart: indexStats.effectiveStart,
    sparkline: indexStats.sparkline,
    dataSource: indexStats.dataSource,
    isDemo: indexStats.isDemo,
    constituentsCount: constituentsCount.mapWith(Number),
    followersCount: followersCount.mapWith(Number),
    likesCount: likesCount.mapWith(Number),
    following: viewerFlag(indexFollows, viewer),
    saved: viewerFlag(indexSaves, viewer),
    liked: viewerFlag(indexLikes, viewer),
  };
}

interface CardSelect {
  where: SQL | undefined;
  orderBy: SQL[];
  limit: number;
  offset?: number;
  viewer: Viewer;
  period: PeriodKey;
}

async function selectCardRows(args: CardSelect) {
  return db
    .select(cardSelection(args.viewer, args.period))
    .from(indices)
    .innerJoin(users, eq(users.id, indices.ownerId))
    .leftJoin(indexStats, eq(indexStats.indexId, indices.id))
    .where(args.where)
    .orderBy(...args.orderBy)
    .limit(args.limit)
    .offset(args.offset ?? 0);
}

type CardRow = Awaited<ReturnType<typeof selectCardRows>>[number];

function toCard(
  row: CardRow,
  viewer: Viewer,
  period: PeriodKey,
  info: ProviderInfo,
): IndexCardData {
  // A row without `effectiveStart` only records that nothing could be computed.
  const hasFigures = row.effectiveStart !== null && row.asOf !== null && row.value !== null;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    category: row.category,
    icon: row.icon,
    color: row.color,
    currency: row.currency,
    creator: {
      id: row.ownerId,
      username: row.creatorUsername,
      displayName: row.creatorDisplayName,
      avatarColor: row.creatorAvatarColor,
      avatarUrl: row.creatorAvatarUrl,
      isEditorial: row.creatorIsEditorial,
      isSample: row.creatorIsSample,
    },
    constituentsCount: row.constituentsCount,
    stats:
      hasFigures && row.asOf !== null && row.value !== null
        ? {
            asOf: row.asOf,
            value: row.value,
            change1d: row.change1d,
            ret1m: row.ret1m,
            retYtd: row.retYtd,
            ret1y: row.ret1y,
            retAll: row.retAll,
            period,
            periodReturn: row.periodReturn,
          }
        : null,
    sparkline: hasFigures ? (row.sparkline ?? []) : [],
    followersCount: row.followersCount,
    likesCount: row.likesCount,
    isExample: row.isExample,
    isEditorPick: row.isEditorPick,
    visibility: row.visibility,
    status: row.status,
    publishedAt: row.publishedAt,
    liveFrom: liveFromOf(row),
    effectiveStart: hasFigures ? row.effectiveStart : null,
    provenance: {
      source: row.dataSource ?? info.name,
      isDemo: row.isDemo ?? info.isDemo,
      asOf: hasFigures ? row.asOf : null,
      delayMinutes: info.delayMinutes,
    },
    viewer: {
      isOwner: viewer !== null && viewer.id === row.ownerId,
      following: row.following,
      saved: row.saved,
      liked: row.liked,
    },
  };
}

/** Runs a card query whose `where` already contains the visibility rule. */
async function selectCards(args: CardSelect): Promise<IndexCardData[]> {
  const info = getMarketData().info;
  const rows = await selectCardRows(args);
  return rows.map((row) => toCard(row, args.viewer, args.period, info));
}

/* ------------------------------------- paging ---------------------------------- */

function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_CARD_LIMIT;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_CARD_LIMIT);
}

function encodeCursor(offset: number): string {
  return Buffer.from(`o:${offset}`).toString("base64url");
}

function decodeCursor(cursor: string | null | undefined): number {
  if (!cursor) return 0;
  const match = /^o:(\d{1,7})$/.exec(Buffer.from(cursor, "base64url").toString("utf8"));
  return match ? Number(match[1]) : 0;
}

/** Fetches one row more than asked for to learn whether another page exists. */
async function selectPage(
  args: Omit<CardSelect, "limit" | "offset" | "period">,
  options: CardListOptions,
): Promise<IndexCardPage> {
  await requestTime();
  await ensureListedIndicesFresh();
  const limit = clampLimit(options.limit);
  const offset = decodeCursor(options.cursor);
  const items = await selectCards({
    ...args,
    period: options.period ?? DEFAULT_CARD_PERIOD,
    limit: limit + 1,
    offset,
  });
  const hasMore = items.length > limit;
  return {
    items: hasMore ? items.slice(0, limit) : items,
    nextCursor: hasMore ? encodeCursor(offset + limit) : null,
  };
}

/* ------------------------------------- lists ----------------------------------- */

function asList(value: string | readonly string[] | undefined): string[] {
  if (value === undefined) return [];
  return (typeof value === "string" ? [value] : [...value]).filter((entry) => entry.length > 0);
}

function wholeNumber(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) ? Math.max(Math.trunc(value), 0) : undefined;
}

function listFilters(query: IndexListQuery, viewer: Viewer, now: Date): SQL[] {
  const filters: SQL[] = [visibleToViewer(viewer)];
  if (query.scope !== "visible") filters.push(publiclyVisible());

  const categories = asList(query.category);
  if (categories.length) filters.push(sql`${indices.category} in ${categories}`);

  const constituent: SQL[] = [];
  const countries = asList(query.country).map((code) => code.toUpperCase());
  if (countries.length) constituent.push(inArray(companies.country, countries));
  const markets = asList(query.market).map((mic) => mic.toUpperCase());
  if (markets.length) constituent.push(inArray(securities.mic, markets));
  const sectors = asList(query.sector);
  if (sectors.length) constituent.push(sql`${companies.sector} in ${sectors}`);
  const industries = asList(query.industry);
  if (industries.length) constituent.push(inArray(companies.industry, industries));
  if (constituent.length) filters.push(hasConstituent(constituent));

  const min = wholeNumber(query.minConstituents);
  if (min !== undefined) filters.push(sql`${constituentsCount} >= ${min}`);
  const max = wholeNumber(query.maxConstituents);
  if (max !== undefined) filters.push(sql`${constituentsCount} <= ${max}`);

  const days = wholeNumber(query.createdWithinDays);
  if (days !== undefined) filters.push(sql`${listedAt} >= ${now.getTime() - days * DAY_MS}`);

  if (query.ownerId) filters.push(eq(indices.ownerId, query.ownerId));
  if (query.ids) filters.push(query.ids.length ? inArray(indices.id, [...query.ids]) : sql`0`);
  if (query.excludeIds?.length) filters.push(notInArray(indices.id, [...query.excludeIds]));
  if (query.isEditorPick !== undefined) filters.push(eq(indices.isEditorPick, query.isEditorPick));
  if (query.isExample !== undefined) filters.push(eq(indices.isExample, query.isExample));
  filters.push(...matchesSearch(searchTerms(query.q)));
  // A performance ranking only compares like with like: an index whose history does not reach
  // back over the whole period has no figure for it (never a shorter-window one) and is left out.
  if (query.sort === "performance") {
    filters.push(isNotNull(PERIOD_COLUMNS[query.period ?? DEFAULT_CARD_PERIOD]));
  }
  return filters;
}

function listOrder(
  sort: IndexListSort,
  query: IndexListQuery,
  period: PeriodKey,
  now: Date,
): SQL[] {
  const popularity = [desc(followersCount), desc(likesCount), desc(listedAt), asc(indices.id)];
  switch (sort) {
    case "recent":
      return [desc(listedAt), asc(indices.id)];
    case "mostFollowed":
      return popularity;
    case "performance":
      // `listFilters` has already left out indices without a figure for the period.
      return [desc(PERIOD_COLUMNS[period]), asc(indices.id)];
    case "relevance":
      return [...(query.q?.trim() ? [asc(relevanceRank(query.q))] : []), ...popularity];
    case "trending":
      return [desc(trendingScore(now)), ...popularity];
  }
}

/**
 * A page of index cards for `viewer`.
 *
 * Filters: category, country / market / sector / industry of a constituent (one constituent has
 * to satisfy all of them), constituent-count range, created within N days, owner, ids, free text,
 * editor's picks, examples. Sorts: `trending` (views, likes, comments, saves and follows of the
 * last 7 days), `mostFollowed`, `recent`, `performance` over `period` (best first; an index whose
 * history is shorter than the period has no figure for it and is not ranked: it is left out of
 * the list and of `countIndexCards`; for `ALL` every index with a track record qualifies),
 * `relevance` (with `q`).
 *
 * By default only public, published indices are listed; `scope: "visible"` adds the viewer's own
 * private indices and drafts. Nothing else of anyone's is ever returned.
 */
export async function listIndexCards(
  query: IndexListQuery,
  viewer: Viewer,
): Promise<IndexCardPage> {
  await requestTime();
  const now = new Date();
  const period = query.period ?? DEFAULT_CARD_PERIOD;
  const sort = query.sort ?? (query.q?.trim() ? "relevance" : "trending");
  return selectPage(
    {
      where: and(...listFilters(query, viewer, now)),
      orderBy: listOrder(sort, query, period, now),
      viewer,
    },
    { period, limit: query.limit, cursor: query.cursor },
  );
}

/**
 * How many indices `listIndexCards(query, viewer)` would list across all its pages (the same
 * filters and visibility rule; `limit` and `cursor` do not matter, and `sort` / `period` only for
 * the `performance` ranking, which leaves out indices without a figure for the period). For
 * result counts next to a filtered list.
 */
export async function countIndexCards(query: IndexListQuery, viewer: Viewer): Promise<number> {
  await requestTime();
  const [row] = await db
    .select({ value: sql<number>`count(*)`.mapWith(Number) })
    .from(indices)
    .innerJoin(users, eq(users.id, indices.ownerId))
    .leftJoin(indexStats, eq(indexStats.indexId, indices.id))
    .where(and(...listFilters(query, viewer, new Date())));
  return row?.value ?? 0;
}

/**
 * The constituent attributes that occur in public, published indices (current version), each
 * with the number of indices holding at least one such company: the options of the country,
 * market, sector and industry filters of `listIndexCards`. Most common first. Viewer-independent.
 */
export async function getIndexListFacets(): Promise<IndexListFacets> {
  await requestTime();
  const held = sql<number>`count(distinct ${indices.id})`.mapWith(Number);
  const facet = (column: SQLiteColumn) =>
    db
      .select({ value: sql<string>`${column}`, count: held })
      .from(indices)
      .innerJoin(indexConstituents, eq(indexConstituents.versionId, indices.currentVersionId))
      .innerJoin(securities, eq(securities.id, indexConstituents.securityId))
      .innerJoin(companies, eq(companies.id, securities.companyId))
      .where(publiclyVisible())
      .groupBy(column)
      .orderBy(desc(held), asc(column));
  const [countries, markets, sectors, industries] = await Promise.all([
    facet(companies.country),
    facet(securities.mic),
    facet(companies.sector),
    facet(companies.industry),
  ]);
  return { countries, markets, sectors, industries };
}

/**
 * One index as a card: for page metadata, the share image, pickers and anywhere else the full
 * detail would be too much. Its figures are brought up to date first. `null` when the index does
 * not exist or the viewer may not see it.
 */
export async function getIndexCard(
  slug: string,
  viewer: Viewer,
  options: { period?: PeriodKey } = {},
): Promise<IndexCardData | null> {
  await requestTime();
  const normalized = normalizeSlug(slug);
  if (!normalized) return null;
  const where = and(eq(indices.slug, normalized), visibleToViewer(viewer));
  const [found] = await db.select({ id: indices.id }).from(indices).where(where).limit(1);
  if (!found) return null;
  try {
    await ensureIndexFresh(found.id);
  } catch (error) {
    // The card falls back to what is cached, or to "no track record yet".
    console.error(`[indices] Could not refresh index ${found.id}:`, error);
  }
  const [card] = await selectCards({
    where,
    orderBy: [asc(indices.id)],
    limit: 1,
    viewer,
    period: options.period ?? DEFAULT_CARD_PERIOD,
  });
  return card ?? null;
}

/**
 * One shelf of a creator's indices: `published` (public, what a profile shows), `private`
 * (published but owner-only) or `drafts`. The last two are empty for anyone but the owner.
 */
export async function getUserIndices(
  ownerId: string,
  viewer: Viewer,
  kind: UserIndicesKind,
  options: CardListOptions = {},
): Promise<IndexCardPage> {
  const shelf =
    kind === "drafts"
      ? eq(indices.status, "draft")
      : and(
          eq(indices.status, "published"),
          eq(indices.visibility, kind === "published" ? "public" : "private"),
        );
  return selectPage(
    {
      where: and(visibleToViewer(viewer), eq(indices.ownerId, ownerId), shelf),
      orderBy:
        kind === "drafts"
          ? [desc(indices.updatedAt), asc(indices.id)]
          : [desc(listedAt), asc(indices.id)],
      viewer,
    },
    options,
  );
}

function reactionTime(table: ReactionTable, userId: string): SQL {
  return sql`(select ${table.createdAt} from ${table} where ${table.indexId} = ${indices.id} and ${table.userId} = ${userId})`;
}

function reactedPage(
  table: ReactionTable,
  userId: string,
  viewer: Viewer,
  options: CardListOptions,
): Promise<IndexCardPage> {
  return selectPage(
    {
      where: and(visibleToViewer(viewer), reactedBy(table, userId)),
      orderBy: [desc(reactionTime(table, userId)), asc(indices.id)],
      viewer,
    },
    options,
  );
}

/**
 * The indices the user follows, for their own library: most recently followed first. An index
 * that has since gone private (and is not theirs) is no longer listed.
 */
export function getFollowedIndices(
  userId: string,
  options: CardListOptions = {},
): Promise<IndexCardPage> {
  return reactedPage(indexFollows, userId, { id: userId }, options);
}

/**
 * The indices `userId` follows as `viewer` may see them, for a public profile. Use this, not
 * `getFollowedIndices`, whenever the page is not the user's own library.
 */
export function getProfileFollowedIndices(
  userId: string,
  viewer: Viewer,
  options: CardListOptions = {},
): Promise<IndexCardPage> {
  return reactedPage(indexFollows, userId, viewer, options);
}

/** The indices the user saved, most recently saved first. Saves are private to the user. */
export function getSavedIndices(
  userId: string,
  options: CardListOptions = {},
): Promise<IndexCardPage> {
  return reactedPage(indexSaves, userId, { id: userId }, options);
}

/** Public indices that share the most companies with an index, then same category, then popularity. */
export async function getSimilarIndices(
  index: { id: string; category: string; currentVersionId: string | null },
  viewer: Viewer,
  limit = 4,
): Promise<IndexCardData[]> {
  await requestTime();
  const shared = sql`(
    select count(*) from index_constituents theirs
    inner join index_constituents ours on ours.security_id = theirs.security_id
    where theirs.version_id = ${indices.currentVersionId} and ours.version_id = ${index.currentVersionId}
  )`;
  const sameCategory = sql`(${indices.category} = ${index.category})`;
  return selectCards({
    where: and(
      visibleToViewer(viewer),
      publiclyVisible(),
      sql`${indices.id} <> ${index.id}`,
      sql`(${shared} > 0 or ${sameCategory})`,
    ),
    orderBy: [desc(shared), desc(sameCategory), desc(followersCount), asc(indices.id)],
    limit,
    viewer,
    period: DEFAULT_CARD_PERIOD,
  });
}

/**
 * The indices visible to `viewer` whose current composition holds a security, most followed
 * first, each with the security's weight in it.
 */
export async function getSecurityIndexMemberships(
  securityId: string,
  viewer: Viewer,
  options: { limit?: number; period?: PeriodKey } = {},
): Promise<SecurityIndexMembership[]> {
  await requestTime();
  await ensureListedIndicesFresh();
  const holds = sql`exists (
    select 1 from ${indexConstituents}
    where ${indexConstituents.versionId} = ${indices.currentVersionId}
      and ${indexConstituents.securityId} = ${securityId}
  )`;
  const cards = await selectCards({
    where: and(visibleToViewer(viewer), holds),
    orderBy: [desc(followersCount), desc(listedAt), asc(indices.id)],
    limit: clampLimit(options.limit),
    viewer,
    period: options.period ?? DEFAULT_CARD_PERIOD,
  });
  if (cards.length === 0) return [];

  const weights = await db
    .select({
      indexId: indices.id,
      targetWeight: indexConstituents.targetWeight,
      currentWeights: indexStats.currentWeights,
    })
    .from(indices)
    .innerJoin(
      indexConstituents,
      and(
        eq(indexConstituents.versionId, indices.currentVersionId),
        eq(indexConstituents.securityId, securityId),
      ),
    )
    .leftJoin(indexStats, eq(indexStats.indexId, indices.id))
    .where(
      inArray(
        indices.id,
        cards.map((card) => card.id),
      ),
    );
  const byIndex = new Map(weights.map((row) => [row.indexId, row]));
  return cards.map((card) => {
    const row = byIndex.get(card.id);
    const current = row?.currentWeights?.[securityId];
    return {
      index: card,
      targetWeight: row?.targetWeight ?? 0,
      currentWeight: card.stats && typeof current === "number" && current > 0 ? current : null,
    };
  });
}

const SUMMARY_DISCLAIMER =
  "An equal-weighted average of the total returns of the indices you follow. It is not a portfolio: nothing is held or allocated, and it is not investment advice.";

/**
 * The combined picture of the indices a user follows: how many there are and the plain average
 * of their returns. Explicitly an average of index returns, not the performance of a portfolio.
 */
export async function getFollowedIndicesSummary(userId: string): Promise<FollowedIndicesSummary> {
  await requestTime();
  await ensureListedIndicesFresh();
  const tracked = sql`${indexStats.effectiveStart} is not null`;
  const average = (column: AnyColumn) =>
    sql<number | null>`avg(case when ${tracked} then ${column} end)`;
  const sample = (column: AnyColumn) =>
    sql<number>`count(case when ${tracked} then ${column} end)`.mapWith(Number);
  const [row] = await db
    .select({
      count: sql<number>`count(*)`.mapWith(Number),
      withTrackRecord: sql<number>`count(case when ${tracked} then 1 end)`.mapWith(Number),
      asOf: sql<string | null>`max(case when ${tracked} then ${indexStats.asOf} end)`,
      isDemo: sql<number | null>`max(${indexStats.isDemo})`,
      avgChange1d: average(indexStats.change1d),
      avgRet1w: average(indexStats.ret1w),
      avgRet1m: average(indexStats.ret1m),
      avgRet3m: average(indexStats.ret3m),
      avgRetYtd: average(indexStats.retYtd),
      avgRet1y: average(indexStats.ret1y),
      avgRetAll: average(indexStats.retAll),
      nChange1d: sample(indexStats.change1d),
      nRet1w: sample(indexStats.ret1w),
      nRet1m: sample(indexStats.ret1m),
      nRet3m: sample(indexStats.ret3m),
      nRetYtd: sample(indexStats.retYtd),
      nRet1y: sample(indexStats.ret1y),
      nRetAll: sample(indexStats.retAll),
      advancers:
        sql<number>`count(case when ${tracked} and ${indexStats.change1d} > 0 then 1 end)`.mapWith(
          Number,
        ),
      decliners:
        sql<number>`count(case when ${tracked} and ${indexStats.change1d} < 0 then 1 end)`.mapWith(
          Number,
        ),
    })
    .from(indexFollows)
    .innerJoin(indices, eq(indices.id, indexFollows.indexId))
    .leftJoin(indexStats, eq(indexStats.indexId, indices.id))
    .where(and(eq(indexFollows.userId, userId), visibleToViewer({ id: userId })));

  const info = getMarketData().info;
  const number = (value: number | null) => (value === null ? null : Number(value));
  return {
    count: row.count,
    withTrackRecord: row.withTrackRecord,
    asOf: row.asOf,
    average: {
      change1d: number(row.avgChange1d),
      ret1w: number(row.avgRet1w),
      ret1m: number(row.avgRet1m),
      ret3m: number(row.avgRet3m),
      retYtd: number(row.avgRetYtd),
      ret1y: number(row.avgRet1y),
      retAll: number(row.avgRetAll),
    },
    sampleSize: {
      change1d: row.nChange1d,
      ret1w: row.nRet1w,
      ret1m: row.nRet1m,
      ret3m: row.nRet3m,
      retYtd: row.nRetYtd,
      ret1y: row.nRet1y,
      retAll: row.nRetAll,
    },
    advancers: row.advancers,
    decliners: row.decliners,
    provenance: {
      source: info.name,
      isDemo: row.isDemo === null ? info.isDemo : Number(row.isDemo) === 1,
      asOf: row.asOf,
      delayMinutes: info.delayMinutes,
    },
    disclaimer: SUMMARY_DISCLAIMER,
  };
}
