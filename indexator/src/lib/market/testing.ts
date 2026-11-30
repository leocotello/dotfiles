/**
 * Test helpers for the market layer: seeds a small reference universe into a test database.
 * Used by unit tests only.
 */

import { benchmarks, companies, exchanges, securities, type DbExecutor } from "@/lib/db";
import { EXCHANGES } from "@/lib/domain/exchanges";

import type { SecurityType, SizeTier } from "./types";

export interface SeedSecurity {
  ticker: string;
  mic: string;
  name: string;
  sector: (typeof companies.$inferInsert)["sector"];
  country: string;
  currency: string;
  sizeTier: SizeTier;
  type?: SecurityType;
  aliases?: string[];
  listedSince?: string | null;
  isActive?: boolean;
}

/** Inserts the exchanges used by `rows`, one company + security per row; returns ids by symbol. */
export async function seedSecurities(
  db: DbExecutor,
  rows: SeedSecurity[],
): Promise<Map<string, string>> {
  const mics = new Set(rows.map((row) => row.mic));
  const venues = EXCHANGES.filter((exchange) => mics.has(exchange.mic)).map(
    ({ mic, code, name, country, currency, timezone }) => ({
      mic,
      code,
      name,
      country,
      currency,
      timezone,
    }),
  );
  if (venues.length) await db.insert(exchanges).values(venues).onConflictDoNothing();

  const ids = new Map<string, string>();
  for (const row of rows) {
    const symbol = `${row.ticker}.${row.mic}`;
    const [company] = await db
      .insert(companies)
      .values({
        slug: symbol.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        name: row.name,
        sector: row.sector,
        country: row.country,
        aliases: row.aliases ?? [],
      })
      .returning({ id: companies.id });
    const [security] = await db
      .insert(securities)
      .values({
        companyId: company.id,
        ticker: row.ticker,
        mic: row.mic,
        symbol,
        currency: row.currency,
        type: row.type ?? "common",
        sizeTier: row.sizeTier,
        listedSince: row.listedSince ?? null,
        isActive: row.isActive ?? true,
      })
      .returning({ id: securities.id });
    ids.set(symbol, security.id);
  }
  return ids;
}

export async function seedBenchmark(
  db: DbExecutor,
  values: { id: string; name: string; securityId: string; sortOrder?: number },
): Promise<void> {
  await db.insert(benchmarks).values({ shortName: values.name, ...values });
}
