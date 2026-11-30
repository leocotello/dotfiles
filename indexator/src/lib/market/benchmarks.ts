/**
 * Benchmark reference data: each market benchmark is tracked through an ETF proxy
 * (`benchmarks.securityId`). Indexator does not license index data; the UI must show
 * `benchmarkProxyNote()` from `@/lib/domain/benchmarks` next to every benchmark.
 */

import { asc, eq } from "drizzle-orm";

import {
  benchmarks,
  companies,
  db as defaultDb,
  exchanges,
  securities,
  type DbExecutor,
} from "@/lib/db";

import type { SecurityListItem } from "./securities";

export interface BenchmarkListItem {
  id: string;
  name: string;
  shortName: string;
  description: string;
  region: string;
  sortOrder: number;
  /** The ETF whose prices stand in for the benchmark. */
  proxy: SecurityListItem;
}

function benchmarkQuery(db: DbExecutor) {
  return db
    .select({
      benchmark: benchmarks,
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
    })
    .from(benchmarks)
    .innerJoin(securities, eq(benchmarks.securityId, securities.id))
    .innerJoin(companies, eq(securities.companyId, companies.id))
    .innerJoin(exchanges, eq(securities.mic, exchanges.mic));
}

type BenchmarkRowJoined = Awaited<ReturnType<typeof benchmarkQuery>>[number];

function toBenchmarkItem(row: BenchmarkRowJoined): BenchmarkListItem {
  const { benchmark, security } = row;
  return {
    id: benchmark.id,
    name: benchmark.name,
    shortName: benchmark.shortName,
    description: benchmark.description,
    region: benchmark.region,
    sortOrder: benchmark.sortOrder,
    proxy: {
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
    },
  };
}

/** Every benchmark with its ETF proxy, in display order. */
export async function listBenchmarks(db: DbExecutor = defaultDb): Promise<BenchmarkListItem[]> {
  const rows = await benchmarkQuery(db).orderBy(asc(benchmarks.sortOrder), asc(benchmarks.id));
  return rows.map(toBenchmarkItem);
}

/** One benchmark with its ETF proxy, or `null` for an unknown id. */
export async function getBenchmarkById(
  id: string,
  db: DbExecutor = defaultDb,
): Promise<BenchmarkListItem | null> {
  const [row] = await benchmarkQuery(db).where(eq(benchmarks.id, id)).limit(1);
  return row ? toBenchmarkItem(row) : null;
}
