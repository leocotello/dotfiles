/**
 * Reference-data queries over the `securities`, `companies` and `exchanges` tables.
 *
 * Every function takes an optional `db` (a database or transaction) and defaults to the app-wide
 * database, so scripts and tests can point it at another file.
 */

import { and, asc, count, eq, inArray, sql, type SQL } from "drizzle-orm";

import {
  companies,
  db as defaultDb,
  exchanges,
  securities,
  type Company,
  type DbExecutor,
  type ExchangeRow,
  type Security,
} from "@/lib/db";
import { EXCHANGES, exchangesMatchingQuery } from "@/lib/domain/exchanges";
import { SECTORS } from "@/lib/domain/sectors";

import type { SecurityRef, SecurityType, SizeTier } from "./types";

/** A security with its company and listing venue. */
export interface SecurityListItem {
  id: string;
  symbol: string;
  ticker: string;
  mic: string;
  currency: string;
  type: SecurityType;
  sizeTier: SizeTier;
  listedSince: string | null;
  isActive: boolean;
  company: Pick<
    Company,
    | "id"
    | "slug"
    | "name"
    | "description"
    | "sector"
    | "industry"
    | "country"
    | "foundedYear"
    | "logoUrl"
    | "aliases"
  >;
  exchange: ExchangeRow;
}

type OneOrMany<T> = T | readonly T[];

export interface SecurityFilter {
  /** Free text: ticker, symbol, company name or alias (case-insensitive). */
  q?: string;
  sector?: OneOrMany<string>;
  /** ISO-2 company (headquarters) country. */
  country?: OneOrMany<string>;
  mic?: OneOrMany<string>;
  sizeTier?: OneOrMany<SizeTier>;
  /**
   * Default `"common"`: only common stock can be an index constituent. Pass `"etf"` for
   * benchmark proxies or `"all"` for both.
   */
  type?: SecurityType | "all";
  /** Include delisted / withdrawn securities. Default `false`. */
  includeInactive?: boolean;
  /** Default 50, at most 200. */
  limit?: number;
  offset?: number;
}

export interface SecurityListResult {
  items: SecurityListItem[];
  /** Number of matches before `limit` / `offset`. */
  total: number;
  limit: number;
  offset: number;
}

export interface FacetCount {
  value: string;
  count: number;
}

export interface SecurityFacets {
  /** In `SECTORS` display order; sectors without securities are left out. */
  sectors: FacetCount[];
  /** Company countries, most securities first. */
  countries: FacetCount[];
  /** Exchanges in `EXCHANGES` display order. */
  exchanges: (FacetCount & { code: string; name: string })[];
}

/** Only common stock can be selected as an index constituent (ETFs are benchmark proxies). */
export function isSelectableForIndex(
  security: Pick<SecurityListItem, "type" | "isActive">,
): boolean {
  return security.type === "common" && security.isActive;
}

const selection = {
  security: securities,
  company: {
    id: companies.id,
    slug: companies.slug,
    name: companies.name,
    description: companies.description,
    sector: companies.sector,
    industry: companies.industry,
    country: companies.country,
    foundedYear: companies.foundedYear,
    logoUrl: companies.logoUrl,
    aliases: companies.aliases,
  },
  exchange: exchanges,
};

interface JoinedRow {
  security: Security;
  company: SecurityListItem["company"];
  exchange: ExchangeRow;
}

function toListItem(row: JoinedRow): SecurityListItem {
  const { security } = row;
  return {
    id: security.id,
    symbol: security.symbol,
    ticker: security.ticker,
    mic: security.mic,
    currency: security.currency,
    type: security.type,
    sizeTier: security.sizeTier,
    listedSince: security.listedSince,
    isActive: security.isActive,
    company: row.company,
    exchange: row.exchange,
  };
}

/** The provider-facing view of a security. */
export function toSecurityRef(item: SecurityListItem): SecurityRef {
  return {
    id: item.id,
    symbol: item.symbol,
    ticker: item.ticker,
    mic: item.mic,
    currency: item.currency,
    type: item.type,
    sizeTier: item.sizeTier,
    sector: item.company.sector,
    listedSince: item.listedSince,
  };
}

function joined(db: DbExecutor) {
  return db
    .select(selection)
    .from(securities)
    .innerJoin(companies, eq(securities.companyId, companies.id))
    .innerJoin(exchanges, eq(securities.mic, exchanges.mic));
}

/** Looks a security up by canonical symbol (`AAPL.XNAS`, case-insensitive). */
export async function getSecurityBySymbol(
  symbol: string,
  db: DbExecutor = defaultDb,
): Promise<SecurityListItem | null> {
  const [row] = await joined(db).where(eq(securities.symbol, symbol.trim().toUpperCase())).limit(1);
  return row ? toListItem(row) : null;
}

/** Securities for `ids`, in the order of `ids`; unknown ids are skipped. */
export async function getSecuritiesByIds(
  ids: readonly string[],
  db: DbExecutor = defaultDb,
): Promise<SecurityListItem[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const rows = await joined(db).where(inArray(securities.id, unique));
  const byId = new Map(rows.map((row) => [row.security.id, toListItem(row)]));
  return unique.flatMap((id) => byId.get(id) ?? []);
}

function asList<T>(value: OneOrMany<T> | undefined): T[] {
  if (value === undefined) return [];
  return (Array.isArray(value) ? [...value] : [value]) as T[];
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

const NO_MATCH_RANK = 6;

/**
 * Search rank: 0 exact ticker/symbol, 1 ticker prefix, 2 name prefix, 3 alias, 4 substring,
 * 5 listed on an exchange the text names ("Euronext", "Tokyo Stock Exchange"), 6 none.
 */
function rankExpression(q: string): SQL<number> {
  const exact = q.toLowerCase();
  const prefix = `${escapeLike(exact)}%`;
  const substring = `%${escapeLike(exact)}%`;
  const exchangeMics = exchangesMatchingQuery(q);
  const aliasLike = (pattern: string) =>
    sql`exists (select 1 from json_each(${companies.aliases}) where lower(json_each.value) like ${pattern} escape '\\')`;
  return sql<number>`case
    when lower(${securities.ticker}) = ${exact} or lower(${securities.symbol}) = ${exact} then 0
    when lower(${securities.ticker}) like ${prefix} escape '\\' then 1
    when lower(${companies.name}) like ${prefix} escape '\\' then 2
    when ${aliasLike(prefix)} then 3
    when lower(${companies.name}) like ${substring} escape '\\'
      or lower(${securities.symbol}) like ${substring} escape '\\'
      or ${aliasLike(substring)} then 4
    when ${exchangeMics.length > 0 ? inArray(securities.mic, exchangeMics) : sql`0`} then 5
    else ${NO_MATCH_RANK} end`;
}

const tierOrder = sql<number>`case ${securities.sizeTier}
  when 'mega' then 0 when 'large' then 1 when 'mid' then 2 else 3 end`;

function filterConditions(filter: SecurityFilter): SQL[] {
  const conditions: SQL[] = [];
  const type = filter.type ?? "common";
  if (type !== "all") conditions.push(eq(securities.type, type));
  if (!filter.includeInactive) conditions.push(eq(securities.isActive, true));
  const sectors = asList(filter.sector);
  if (sectors.length) conditions.push(inArray(companies.sector, sectors as Company["sector"][]));
  const countries = asList(filter.country).map((code) => code.toUpperCase());
  if (countries.length) conditions.push(inArray(companies.country, countries));
  const mics = asList(filter.mic).map((mic) => mic.toUpperCase());
  if (mics.length) conditions.push(inArray(securities.mic, mics));
  const tiers = asList(filter.sizeTier);
  if (tiers.length) conditions.push(inArray(securities.sizeTier, tiers));
  return conditions;
}

/**
 * Browse / search securities. With `q`, results are ranked exact ticker > ticker prefix > name
 * prefix > alias > substring > listed on an exchange the text names, then by size tier (largest
 * first) and name; without `q`, by size tier and name.
 */
export async function listSecurities(
  filter: SecurityFilter = {},
  db: DbExecutor = defaultDb,
): Promise<SecurityListResult> {
  const limit = Math.min(Math.max(Math.trunc(filter.limit ?? 50), 1), 200);
  const offset = Math.max(Math.trunc(filter.offset ?? 0), 0);
  const conditions = filterConditions(filter);
  const q = filter.q?.trim() ?? "";
  const rank = q ? rankExpression(q) : null;
  if (rank) conditions.push(sql`${rank} < ${NO_MATCH_RANK}`);
  const where = conditions.length ? and(...conditions) : undefined;

  const order = [
    ...(rank ? [asc(rank)] : []),
    asc(tierOrder),
    asc(companies.name),
    asc(securities.symbol),
  ];
  const [rows, [{ total }]] = await Promise.all([
    joined(db)
      .where(where)
      .orderBy(...order)
      .limit(limit)
      .offset(offset),
    db
      .select({ total: count() })
      .from(securities)
      .innerJoin(companies, eq(securities.companyId, companies.id))
      .where(where),
  ]);
  return { items: rows.map(toListItem), total, limit, offset };
}

/** Counts of active common securities per sector, country and exchange, for browse filters. */
export async function getSecurityFacets(db: DbExecutor = defaultDb): Promise<SecurityFacets> {
  const base = and(eq(securities.type, "common"), eq(securities.isActive, true));
  const [sectorRows, countryRows, exchangeRows] = await Promise.all([
    db
      .select({ value: companies.sector, count: count() })
      .from(securities)
      .innerJoin(companies, eq(securities.companyId, companies.id))
      .where(base)
      .groupBy(companies.sector),
    db
      .select({ value: companies.country, count: count() })
      .from(securities)
      .innerJoin(companies, eq(securities.companyId, companies.id))
      .where(base)
      .groupBy(companies.country),
    db
      .select({ value: securities.mic, code: exchanges.code, name: exchanges.name, count: count() })
      .from(securities)
      .innerJoin(exchanges, eq(securities.mic, exchanges.mic))
      .where(base)
      .groupBy(securities.mic, exchanges.code, exchanges.name),
  ]);

  const sectorOrder = new Map<string, number>(SECTORS.map((sector, index) => [sector, index]));
  const micOrder = new Map<string, number>(
    EXCHANGES.map((exchange, index) => [exchange.mic, index]),
  );
  const position = (order: Map<string, number>, key: string) => order.get(key) ?? order.size;
  return {
    sectors: [...sectorRows].sort(
      (a, b) => position(sectorOrder, a.value) - position(sectorOrder, b.value),
    ),
    countries: [...countryRows].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
    exchanges: [...exchangeRows].sort(
      (a, b) =>
        position(micOrder, a.value) - position(micOrder, b.value) || a.value.localeCompare(b.value),
    ),
  };
}

/** Provider refs of every active security, for the refresh script. */
export async function listActiveSecurityRefs(db: DbExecutor = defaultDb): Promise<SecurityRef[]> {
  const rows = await joined(db)
    .where(eq(securities.isActive, true))
    .orderBy(asc(securities.symbol));
  return rows.map((row) => toSecurityRef(toListItem(row)));
}
