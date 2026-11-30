/**
 * Reference data: exchanges, companies + securities (universe files, the `security` records inside
 * the example indices, benchmark ETF proxies) and benchmarks.
 *
 * The demo provider derives everything else it needs from the stored row: prices from the symbol,
 * sector and size tier, shares outstanding from the size tier (`SIZE_TIER_BOUNDS_USD`), the first
 * price from `listedSince`. So no fundamentals are stored for it.
 */

import { inArray } from "drizzle-orm";

import { securityRecordSymbol, type SecurityRecord } from "@/data/seed/schema";
import { benchmarks, companies, exchanges, securities, type Database } from "@/lib/db";
import type { SecurityType } from "@/lib/market/types";
import { newId } from "@/lib/utils/ids";
import { slugify } from "@/lib/utils/slug";

import type { SeedData } from "./load";
import type { SeedLogger } from "./types";

/** Where a security record came from; earlier kinds win a conflict at equal confidence. */
export type SecuritySourceKind = "universe" | "benchmark" | "index";

export interface SecuritySource {
  /** Seed file the record is in, relative to the seed directory. */
  file: string;
  kind: SecuritySourceKind;
  type: SecurityType;
  record: SecurityRecord;
}

export interface MergedSecurity {
  symbol: string;
  type: SecurityType;
  record: SecurityRecord;
  /** File of the record that was kept. */
  file: string;
}

/** Two records for one `TICKER.MIC` that disagree; `kept` won by the rule of `mergeSecurityRecords`. */
export interface SecurityConflict {
  symbol: string;
  kept: string;
  dropped: string;
  fields: string[];
}

const KIND_RANK: Record<SecuritySourceKind, number> = { universe: 0, benchmark: 1, index: 2 };

const COMPARED_FIELDS = [
  "name",
  "sector",
  "industry",
  "country",
  "currency",
  "sizeTier",
  "description",
  "foundedYear",
  "listedSince",
  "aliases",
] as const satisfies readonly (keyof SecurityRecord)[];

function differingFields(a: SecuritySource, b: SecuritySource): string[] {
  const fields: string[] = COMPARED_FIELDS.filter(
    (field) => JSON.stringify(a.record[field]) !== JSON.stringify(b.record[field]),
  );
  if (a.type !== b.type) fields.push("type");
  return fields;
}

/** `true` when `candidate` should replace `current`: higher confidence, then the universe file. */
function outranks(candidate: SecuritySource, current: SecuritySource): boolean {
  const confidence = (source: SecuritySource) => (source.record.confidence === "high" ? 0 : 1);
  if (confidence(candidate) !== confidence(current)) {
    return confidence(candidate) < confidence(current);
  }
  return KIND_RANK[candidate.kind] < KIND_RANK[current.kind];
}

/**
 * De-duplicates security records by ticker + MIC. When two records disagree the one with confidence
 * `high` wins, then the one from a universe file (then a benchmark proxy, then an index file), then
 * the first one seen; every disagreement is returned as a conflict. Output is sorted by symbol.
 */
export function mergeSecurityRecords(sources: readonly SecuritySource[]): {
  securities: MergedSecurity[];
  conflicts: SecurityConflict[];
} {
  const chosen = new Map<string, SecuritySource>();
  const conflicts: SecurityConflict[] = [];
  for (const source of sources) {
    const symbol = securityRecordSymbol(source.record);
    const current = chosen.get(symbol);
    if (!current) {
      chosen.set(symbol, source);
      continue;
    }
    const fields = differingFields(current, source);
    if (fields.length === 0) continue;
    const replace = outranks(source, current);
    const [kept, dropped] = replace ? [source, current] : [current, source];
    conflicts.push({ symbol, kept: kept.file, dropped: dropped.file, fields });
    if (replace) chosen.set(symbol, source);
  }
  const merged = [...chosen.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([symbol, source]) => ({
      symbol,
      type: source.type,
      record: source.record,
      file: source.file,
    }));
  return { securities: merged, conflicts };
}

/** Every security record of the seed files, universe first, in file order. */
export function collectSecuritySources(data: SeedData): SecuritySource[] {
  const sources: SecuritySource[] = [];
  for (const { file, data: universe } of data.universe) {
    for (const record of universe.securities) {
      sources.push({ file, kind: "universe", type: "common", record });
    }
  }
  for (const benchmark of data.benchmarks) {
    sources.push({
      file: `benchmarks.json#${benchmark.id}`,
      kind: "benchmark",
      type: "etf",
      record: benchmark.proxy,
    });
  }
  for (const { file, data: index } of data.indices) {
    for (const constituent of index.constituents) {
      sources.push({ file, kind: "index", type: "common", record: constituent.security });
    }
  }
  return sources;
}

export interface ReferenceSeedReport {
  exchanges: number;
  securities: number;
  benchmarks: number;
  /** Securities across all files after de-duplication. */
  distinctSecurities: number;
  conflicts: SecurityConflict[];
  /** Security id by `TICKER.MIC`, for every seeded security (new or existing). */
  securityIds: Map<string, string>;
}

const INSERT_CHUNK = 100;

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    out.push(items.slice(start, start + size));
  }
  return out;
}

async function securityIdsBySymbol(db: Database): Promise<Map<string, string>> {
  const rows = await db.select({ id: securities.id, symbol: securities.symbol }).from(securities);
  return new Map(rows.map((row) => [row.symbol, row.id]));
}

/**
 * Inserts exchanges, companies + securities and benchmarks that are not in the database yet
 * (natural keys: MIC, `TICKER.MIC`, benchmark id). Existing rows are left exactly as they are.
 */
export async function seedReferenceData(
  db: Database,
  data: SeedData,
  log: SeedLogger,
): Promise<ReferenceSeedReport> {
  const insertedExchanges = await db
    .insert(exchanges)
    .values(data.exchanges)
    .onConflictDoNothing()
    .returning({ mic: exchanges.mic });

  const { securities: merged, conflicts } = mergeSecurityRecords(collectSecuritySources(data));
  for (const conflict of conflicts) {
    log(
      `[seed] ${conflict.symbol}: records disagree on ${conflict.fields.join(", ")}; kept ${conflict.kept}, ignored ${conflict.dropped}`,
    );
  }

  const existing = await securityIdsBySymbol(db);
  const missing = merged.filter((security) => !existing.has(security.symbol));
  if (missing.length > 0) {
    const takenSlugs = new Set(
      (await db.select({ slug: companies.slug }).from(companies)).map((row) => row.slug),
    );
    const companyRows: (typeof companies.$inferInsert)[] = [];
    const securityRows: (typeof securities.$inferInsert)[] = [];
    for (const { symbol, type, record } of missing) {
      let slug = slugify(record.name, 80);
      if (!slug || takenSlugs.has(slug)) slug = slugify(`${record.name} ${symbol}`, 100);
      takenSlugs.add(slug);
      const companyId = newId();
      companyRows.push({
        id: companyId,
        slug,
        name: record.name,
        description: record.description,
        sector: record.sector,
        industry: record.industry,
        country: record.country,
        foundedYear: record.foundedYear,
        aliases: record.aliases,
      });
      securityRows.push({
        companyId,
        ticker: record.ticker,
        mic: record.mic,
        symbol,
        currency: record.currency,
        type,
        sizeTier: record.sizeTier,
        listedSince: record.listedSince,
        isActive: true,
      });
    }
    await db.transaction(async (tx) => {
      for (const part of chunks(companyRows, INSERT_CHUNK)) await tx.insert(companies).values(part);
      for (const part of chunks(securityRows, INSERT_CHUNK)) {
        await tx.insert(securities).values(part);
      }
    });
  }

  const securityIds = await securityIdsBySymbol(db);
  const benchmarkRows = data.benchmarks.map((benchmark) => {
    const securityId = securityIds.get(securityRecordSymbol(benchmark.proxy));
    if (!securityId) throw new Error(`[seed] Proxy of benchmark ${benchmark.id} was not stored.`);
    return {
      id: benchmark.id,
      name: benchmark.name,
      shortName: benchmark.shortName,
      description: benchmark.description,
      region: benchmark.region,
      securityId,
      sortOrder: benchmark.sortOrder,
    };
  });
  const insertedBenchmarks = await db
    .insert(benchmarks)
    .values(benchmarkRows)
    .onConflictDoNothing()
    .returning({ id: benchmarks.id });

  const seededSymbols = new Set(merged.map((security) => security.symbol));
  const known = new Map([...securityIds].filter(([symbol]) => seededSymbols.has(symbol)));
  return {
    exchanges: insertedExchanges.length,
    securities: missing.length,
    benchmarks: insertedBenchmarks.length,
    distinctSecurities: merged.length,
    conflicts,
    securityIds: known,
  };
}

/** Security ids for symbols that must exist; throws naming the missing ones. */
export async function requireSecurityIds(
  db: Database,
  symbols: readonly string[],
): Promise<Map<string, string>> {
  const rows = await db
    .select({ id: securities.id, symbol: securities.symbol })
    .from(securities)
    .where(inArray(securities.symbol, [...symbols]));
  const ids = new Map(rows.map((row) => [row.symbol, row.id]));
  const missing = symbols.filter((symbol) => !ids.has(symbol));
  if (missing.length > 0) throw new Error(`[seed] Unknown securities: ${missing.join(", ")}`);
  return ids;
}
