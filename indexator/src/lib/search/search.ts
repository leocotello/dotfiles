/**
 * Universal search: companies / securities, indices, creators and categories in one call.
 *
 * Matching is accent- and case-insensitive (`./fold`), on the whole query as one phrase. `%`, `_`
 * and `\` in a query are literal characters, never wildcards. Ranking within a group: exact
 * ticker / username / name first, then prefix, then word prefix, then substring; popularity breaks
 * ties.
 *
 * How: SQL narrows each group to candidates (rows whose ASCII text matches with `lower()`, plus
 * every row holding non-ASCII text, at most `CANDIDATE_CAP`, likeliest first), and one ranking
 * function per group folds and ranks them in JavaScript, so the rule is written once.
 *
 * Privacy: indices go through `visibleToViewer` (public + published, plus the viewer's own); a
 * private profile is found by its exact username only and shows no follower count.
 */

import "server-only";

import { and, asc, count, desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";

import {
  companies,
  db,
  exchanges,
  indexConstituents,
  indexFollows,
  indices,
  securities,
  userFollows,
  users,
} from "@/lib/db";
import { CATEGORIES } from "@/lib/domain/categories";
import { exchangesMatchingQuery } from "@/lib/domain/exchanges";
import { listIndexCards, publiclyVisible, visibleToViewer, type Viewer } from "@/lib/indices";
import { requestTime } from "@/lib/indices/request-time";

import { containsSql, foldText, matchTier, nonAsciiSql, startsWithSql } from "./fold";
import type {
  SearchCategory,
  SearchCompany,
  SearchCreator,
  SearchIndex,
  SearchResults,
  SearchScope,
} from "./types";

export const SEARCH_QUERY_MAX = 100;
export const DEFAULT_SEARCH_LIMIT = 5;
export const MAX_SEARCH_LIMIT = 20;
/** Rows of one group ranked in JavaScript at most. */
const CANDIDATE_CAP = 400;

export interface SearchOptions {
  /** Results per group (default 5, max 20). */
  limit?: number;
  /** Only this group (default `all`). */
  scope?: SearchScope;
}

function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_SEARCH_LIMIT;
  return Math.min(MAX_SEARCH_LIMIT, Math.max(1, Math.floor(limit)));
}

/** The query as it is matched: one line, at most `SEARCH_QUERY_MAX` characters. */
export function normalizeQuery(q: string): string {
  return q.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, SEARCH_QUERY_MAX);
}

/** Ranked candidates, best first: lower rank, then higher `popularity`, then `key`. */
function best<T>(
  rows: T[],
  rankOf: (row: T) => number | null,
  popularity: (row: T) => number,
  key: (row: T) => string,
  limit: number,
): T[] {
  return rows
    .flatMap((row) => {
      const rank = rankOf(row);
      return rank === null ? [] : [{ row, rank }];
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        popularity(b.row) - popularity(a.row) ||
        key(a.row).localeCompare(key(b.row)),
    )
    .slice(0, limit)
    .map(({ row }) => row);
}

function minTier(...tiers: (number | null)[]): number | null {
  const found = tiers.filter((tier): tier is number => tier !== null);
  return found.length ? Math.min(...found) : null;
}

/* ----------------------------------- companies --------------------------------- */

const holder = alias(indices, "holder");

/** Public indices whose current composition holds the security. */
const publicIndexCount = sql<number>`(select count(*) from ${indexConstituents}
  inner join ${indices} as ${sql.identifier("holder")} on ${holder.currentVersionId} = ${indexConstituents.versionId}
  where ${indexConstituents.securityId} = ${securities.id} and ${publiclyVisible(holder)})`.mapWith(
  Number,
);

const SIZE_ORDER = { mega: 0, large: 1, mid: 2, small: 3 } as const;
const sizeOrder = sql`case ${securities.sizeTier} when 'mega' then 0 when 'large' then 1 when 'mid' then 2 else 3 end`;

const companyColumns = {
  securityId: securities.id,
  symbol: securities.symbol,
  ticker: securities.ticker,
  name: companies.name,
  aliases: companies.aliases,
  mic: exchanges.mic,
  exchangeCode: exchanges.code,
  country: companies.country,
  sector: companies.sector,
  type: securities.type,
  sizeTier: securities.sizeTier,
  indexCount: publicIndexCount,
};

interface CompanyRow {
  securityId: string;
  symbol: string;
  ticker: string;
  name: string;
  aliases: string[];
  mic: string;
  exchangeCode: string;
  country: string;
  sector: string;
  type: "common" | "etf";
  sizeTier: keyof typeof SIZE_ORDER;
  indexCount: number;
}

function toCompany(row: CompanyRow, matchedAlias: string | null): SearchCompany {
  return {
    securityId: row.securityId,
    symbol: row.symbol,
    ticker: row.ticker,
    name: row.name,
    exchange: { mic: row.mic, code: row.exchangeCode },
    country: row.country,
    sector: row.sector,
    type: row.type,
    matchedAlias,
    indexCount: row.indexCount,
  };
}

/**
 * 0 exact ticker or symbol · 1 exact name or alias · 2 ticker prefix · 3 name prefix · 4 word
 * prefix of the name, or alias prefix · 5 substring of name or alias · 6 listed on an exchange the
 * text names (`exchangeMics`: by code, MIC, name or alias). `alias` is the alias to show when it
 * matched better than the name.
 */
function companyRank(
  row: CompanyRow,
  q: string,
  exchangeMics: ReadonlySet<string>,
): { rank: number; alias: string | null } | null {
  const ticker = row.ticker.toLowerCase();
  if (ticker === q || row.symbol.toLowerCase() === q) return { rank: 0, alias: null };
  const name = matchTier(foldText(row.name), q);
  const bestAlias = row.aliases
    .map((value) => ({ value, tier: matchTier(foldText(value), q) }))
    .filter((entry): entry is { value: string; tier: 0 | 1 | 2 | 3 } => entry.tier !== null)
    .sort((a, b) => a.tier - b.tier)[0];
  const aliasTier = bestAlias?.tier ?? null;
  const shownAlias = bestAlias && (name === null || bestAlias.tier < name) ? bestAlias.value : null;
  let rank: number | null = null;
  if (name === 0 || aliasTier === 0) rank = 1;
  else if (ticker.startsWith(q)) rank = 2;
  else if (name === 1) rank = 3;
  else if (name === 2 || aliasTier === 1) rank = 4;
  else if (minTier(name, aliasTier) !== null) rank = 5;
  else if (exchangeMics.has(row.mic)) rank = 6;
  return rank === null ? null : { rank, alias: shownAlias };
}

async function searchCompanies(q: string, limit: number): Promise<SearchCompany[]> {
  const aliasContains = sql`exists (select 1 from json_each(${companies.aliases}) where ${containsSql(sql`json_each.value`, q)})`;
  const nonAscii = or(nonAsciiSql(companies.name), nonAsciiSql(companies.aliases)) as SQL;
  const exchangeMics = exchangesMatchingQuery(q);
  const rows: CompanyRow[] = await db
    .select(companyColumns)
    .from(securities)
    .innerJoin(companies, eq(companies.id, securities.companyId))
    .innerJoin(exchanges, eq(exchanges.mic, securities.mic))
    .where(
      and(
        eq(securities.isActive, true),
        or(
          nonAscii,
          containsSql(securities.ticker, q),
          sql`lower(${securities.symbol}) = ${q}`,
          containsSql(companies.name, q),
          aliasContains,
          exchangeMics.length > 0 ? inArray(securities.mic, exchangeMics) : undefined,
        ),
      ),
    )
    .orderBy(
      desc(nonAscii),
      sql`case when lower(${securities.ticker}) = ${q} then 0 when ${startsWithSql(companies.name, q)} then 1 else 2 end`,
      desc(publicIndexCount),
      asc(sizeOrder),
      asc(securities.id),
    )
    .limit(CANDIDATE_CAP);

  const named = new Set<string>(exchangeMics);
  const ranks = new Map(rows.map((row) => [row.securityId, companyRank(row, q, named)]));
  return best(
    rows,
    (row) => ranks.get(row.securityId)?.rank ?? null,
    (row) => row.indexCount * 10 - SIZE_ORDER[row.sizeTier],
    (row) => `${row.name}\u0000${row.securityId}`,
    limit,
  ).map((row) => toCompany(row, ranks.get(row.securityId)?.alias ?? null));
}

/* ------------------------------------ indices ---------------------------------- */

const indexFollowers =
  sql<number>`(select count(*) from ${indexFollows} where ${indexFollows.indexId} = ${indices.id})`.mapWith(
    Number,
  );

interface IndexRow {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  tags: string[];
  category: string;
  icon: SearchIndex["icon"];
  color: SearchIndex["color"];
  visibility: SearchIndex["visibility"];
  status: SearchIndex["status"];
  creatorId: string;
  creatorUsername: string;
  creatorDisplayName: string;
  followersCount: number;
}

function toSearchIndex(row: IndexRow): SearchIndex {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    category: row.category,
    icon: row.icon,
    color: row.color,
    creator: {
      id: row.creatorId,
      username: row.creatorUsername,
      displayName: row.creatorDisplayName,
    },
    followersCount: row.followersCount,
    visibility: row.visibility,
    status: row.status,
  };
}

/** 0 exact name · 1 name prefix · 2 word prefix · 3 exact tag · 4 name substring · 5 tag / tagline substring. */
function indexRank(row: IndexRow, q: string): number | null {
  const name = matchTier(foldText(row.name), q);
  if (name !== null && name <= 2) return name;
  const tags = row.tags.map((tag) => foldText(tag));
  if (tags.includes(q)) return 3;
  if (name === 3) return 4;
  if (tags.some((tag) => tag.includes(q)) || foldText(row.tagline).includes(q)) return 5;
  return null;
}

async function searchIndices(q: string, viewer: Viewer, limit: number): Promise<SearchIndex[]> {
  const nonAscii = or(
    nonAsciiSql(indices.name),
    nonAsciiSql(indices.tagline),
    nonAsciiSql(indices.tags),
  ) as SQL;
  const rows: IndexRow[] = await db
    .select({
      id: indices.id,
      slug: indices.slug,
      name: indices.name,
      tagline: indices.tagline,
      tags: indices.tags,
      category: indices.category,
      icon: indices.icon,
      color: indices.color,
      visibility: indices.visibility,
      status: indices.status,
      creatorId: users.id,
      creatorUsername: users.username,
      creatorDisplayName: users.displayName,
      followersCount: indexFollowers,
    })
    .from(indices)
    .innerJoin(users, eq(users.id, indices.ownerId))
    .where(
      and(
        visibleToViewer(viewer),
        or(
          nonAscii,
          containsSql(indices.name, q),
          containsSql(indices.tagline, q),
          containsSql(indices.tags, q),
        ),
      ),
    )
    .orderBy(
      desc(nonAscii),
      sql`case when ${startsWithSql(indices.name, q)} then 0 else 1 end`,
      desc(indexFollowers),
      asc(indices.id),
    )
    .limit(CANDIDATE_CAP);
  return best(
    rows,
    (row) => indexRank(row, q),
    (row) => row.followersCount,
    (row) => `${row.name}\u0000${row.id}`,
    limit,
  ).map(toSearchIndex);
}

/* ----------------------------------- creators ---------------------------------- */

const userFollowers =
  sql<number>`(select count(*) from ${userFollows} where ${userFollows.followingId} = ${users.id})`.mapWith(
    Number,
  );

interface CreatorRow extends Omit<SearchCreator, "followersCount"> {
  followersCount: number;
}

/**
 * 0 exact username (the only way to find a private profile) · 1 username prefix · 2 display name
 * exact or prefix · 3 word prefix of the display name · 4 any other substring.
 */
function creatorRank(row: CreatorRow, handle: string): number | null {
  if (row.username === handle) return 0;
  if (row.isPrivate) return null;
  if (row.username.startsWith(handle)) return 1;
  const display = matchTier(foldText(row.displayName), handle);
  if (display === 0 || display === 1) return 2;
  if (display === 2) return 3;
  if (display === 3 || row.username.includes(handle)) return 4;
  return null;
}

async function searchCreators(q: string, limit: number): Promise<SearchCreator[]> {
  const handle = q.replace(/^@+/, "").trim();
  if (!handle) return [];
  const rows: CreatorRow[] = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
      avatarUrl: users.avatarUrl,
      isEditorial: users.isEditorial,
      isSample: users.isSample,
      isPrivate: users.isPrivate,
      followersCount: userFollowers,
    })
    .from(users)
    .where(
      or(
        eq(users.username, handle),
        and(
          eq(users.isPrivate, false),
          or(
            nonAsciiSql(users.displayName),
            containsSql(users.username, handle),
            containsSql(users.displayName, handle),
          ),
        ),
      ),
    )
    .orderBy(
      sql`case when ${users.username} = ${handle} then 0 else 1 end`,
      desc(nonAsciiSql(users.displayName)),
      desc(userFollowers),
      asc(users.username),
    )
    .limit(CANDIDATE_CAP);
  return best(
    rows,
    (row) => creatorRank(row, handle),
    (row) => row.followersCount,
    (row) => row.username,
    limit,
  ).map((row) => ({ ...row, followersCount: row.isPrivate ? null : row.followersCount }));
}

/* ---------------------------------- categories --------------------------------- */

async function publicCategoryCounts(): Promise<Map<string, number>> {
  const rows = await db
    .select({ category: indices.category, value: count() })
    .from(indices)
    .where(publiclyVisible())
    .groupBy(indices.category);
  return new Map(rows.map((row) => [row.category, row.value]));
}

type Category = (typeof CATEGORIES)[number];

function toCategory(category: Category, counts: Map<string, number>): SearchCategory {
  return {
    slug: category.slug,
    name: category.name,
    description: category.description,
    icon: category.icon,
    indexCount: counts.get(category.slug) ?? 0,
  };
}

function categoryRank(category: Category, q: string): number | null {
  return minTier(
    matchTier(foldText(category.name), q),
    matchTier(category.slug.replace(/-/g, " "), q),
  );
}

async function searchCategories(q: string, limit: number): Promise<SearchCategory[]> {
  const matching = CATEGORIES.filter((category) => categoryRank(category, q) !== null);
  if (matching.length === 0) return [];
  const counts = await publicCategoryCounts();
  const order = new Map<string, number>(
    CATEGORIES.map((category, position) => [category.slug, position]),
  );
  return best(
    matching,
    (category) => categoryRank(category, q),
    (category) => (counts.get(category.slug) ?? 0) * 100 - (order.get(category.slug) ?? 0),
    (category) => category.slug,
    limit,
  ).map((category) => toCategory(category, counts));
}

/* ---------------------------------- suggestions -------------------------------- */

/**
 * What to show before anything is typed: trending public indices, the categories with the most
 * public indices and the companies held by the most public indices.
 */
export async function getSearchSuggestions(
  viewer: Viewer,
  options: SearchOptions = {},
): Promise<SearchResults> {
  await requestTime();
  const limit = clampLimit(options.limit);
  const scope = options.scope ?? "all";
  const want = (group: SearchScope) => scope === "all" || scope === group;

  const [trending, counts, popularCompanies] = await Promise.all([
    want("indices") ? listIndexCards({ sort: "trending", limit }, viewer) : null,
    want("categories") ? publicCategoryCounts() : null,
    want("companies")
      ? db
          .select(companyColumns)
          .from(securities)
          .innerJoin(companies, eq(companies.id, securities.companyId))
          .innerJoin(exchanges, eq(exchanges.mic, securities.mic))
          .where(and(eq(securities.isActive, true), eq(securities.type, "common")))
          .orderBy(desc(publicIndexCount), asc(sizeOrder), asc(companies.name), asc(securities.id))
          .limit(limit)
      : null,
  ]);

  const categoryOrder = CATEGORIES.map((category, position) => ({ category, position }));
  return {
    query: "",
    isSuggestions: true,
    indices: (trending?.items ?? []).map((card) => ({
      id: card.id,
      slug: card.slug,
      name: card.name,
      tagline: card.tagline,
      category: card.category,
      icon: card.icon,
      color: card.color,
      creator: {
        id: card.creator.id,
        username: card.creator.username,
        displayName: card.creator.displayName,
      },
      followersCount: card.followersCount,
      visibility: card.visibility,
      status: card.status,
    })),
    categories: counts
      ? categoryOrder
          .sort(
            (a, b) =>
              (counts.get(b.category.slug) ?? 0) - (counts.get(a.category.slug) ?? 0) ||
              a.position - b.position,
          )
          .slice(0, limit)
          .map(({ category }) => toCategory(category, counts))
      : [],
    companies: (popularCompanies ?? []).map((row) => toCompany(row, null)),
    creators: [],
  };
}

/* ------------------------------------- search ---------------------------------- */

/**
 * Searches everything `viewer` may see. An empty (or whitespace-only) query returns suggestions
 * (`isSuggestions: true`). `scope` restricts the work to one group; the others come back empty.
 */
export async function searchAll(
  q: string,
  viewer: Viewer,
  options: SearchOptions = {},
): Promise<SearchResults> {
  const query = normalizeQuery(typeof q === "string" ? q : "");
  const folded = foldText(query);
  if (!folded) return getSearchSuggestions(viewer, options);
  await requestTime();
  const limit = clampLimit(options.limit);
  const scope = options.scope ?? "all";
  const want = (group: SearchScope) => scope === "all" || scope === group;

  const [companyResults, indexResults, creatorResults, categoryResults] = await Promise.all([
    want("companies") ? searchCompanies(folded, limit) : [],
    want("indices") ? searchIndices(folded, viewer, limit) : [],
    want("creators") ? searchCreators(folded, limit) : [],
    want("categories") ? searchCategories(folded, limit) : [],
  ]);
  return {
    query,
    isSuggestions: false,
    companies: companyResults,
    indices: indexResults,
    creators: creatorResults,
    categories: categoryResults,
  };
}
