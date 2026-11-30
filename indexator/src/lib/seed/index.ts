/**
 * Seeding (server-only; used by `scripts/seed.ts` and tests).
 *
 *   const report = await runSeed({ db });   // db = the app database of `@/lib/db`
 *
 * Steps, each idempotent (natural keys; rows that exist are left alone, nothing is duplicated):
 * 1. `loadSeedData()` — parses every file in `src/data/seed` and throws a `SeedFileError` naming
 *    the file and the zod issues when one is invalid. Nothing is written before all files pass.
 * 2. `seedReferenceData()` — exchanges, companies + securities (de-duplicated by ticker + MIC,
 *    conflicts logged), benchmarks.
 * 3. `seedAccounts()` — the sample accounts: `isSample`, no password, onboarded.
 * 4. `seedExampleIndices()` — every example through `saveDraft` → `publishIndex` as its creator;
 *    `publishedAt` is now (all earlier history is a backtest).
 * 5. `seedCommunity()` / `seedDemoAccount()` — follows, reactions, comments, collections, views,
 *    the demo account's own indices and collection.
 * 6. Today's editorial Index of the Day (only when today has none), then
 *    `refreshAllIndices({ onlyStale: true })` so every index has values and stats.
 */

import "server-only";

import { eq, inArray, sql } from "drizzle-orm";

import { db as appDb, indexOfTheDay, indexStats, indices, type Database } from "@/lib/db";
import { refreshAllIndices, type RefreshReport } from "@/lib/indices";
import { setEditorialIndexOfTheDay } from "@/lib/social";
import { toISODate } from "@/lib/utils/dates";

import { seedAccounts } from "./accounts";
import { seedCommunity, type CommunitySeedReport } from "./community";
import { seedDemoAccount, type DemoSeedReport } from "./demo";
import { seedExampleIndices } from "./examples";
import { loadSeedData, type SeedData } from "./load";
import { seedReferenceData, type SecurityConflict } from "./reference";
import { required, type SeedLogger } from "./types";

export {
  BANNED_COMMENT_PHRASES,
  COMMENTS,
  containsBannedPhrase,
  DEMO_STATE,
  ENGAGEMENT,
  PUBLIC_COLLECTIONS,
  USER_FOLLOWS,
} from "./content";
export { DEFAULT_SEED_DIR, loadSeedData, parseSeedFile, SeedFileError } from "./load";
export type { SeedData, SeedFile } from "./load";
export {
  collectSecuritySources,
  mergeSecurityRecords,
  seedReferenceData,
  type MergedSecurity,
  type SecurityConflict,
  type SecuritySource,
  type SecuritySourceKind,
} from "./reference";
export { seedAccounts } from "./accounts";
export { exampleDraftInput, seedExampleIndices } from "./examples";
export { seedCommunity, VIEW_HISTORY_DAYS } from "./community";
export { seedDemoAccount } from "./demo";
export type { DemoSeedReport } from "./demo";
export type { CommunitySeedReport } from "./community";
export type { SeedLogger } from "./types";
export { runScheduledRefresh, type ScheduledRefreshReport } from "./refresh";

/** The editorial Index of the Day the seed sets for the day it runs. */
export const SEED_INDEX_OF_THE_DAY = {
  slug: "women-at-the-helm",
  blurb:
    "A leadership screen where every constituent cites a public source for who runs the company, with the date it was checked.",
} as const;

export interface SeedReport {
  durationMs: number;
  /** Rows inserted by this run (0 everywhere on a second run). */
  inserted: { exchanges: number; securities: number; benchmarks: number; accounts: number };
  distinctSecurities: number;
  conflicts: SecurityConflict[];
  examples: { created: string[]; existing: string[] };
  community: CommunitySeedReport;
  demo: DemoSeedReport;
  indexOfTheDay: { date: string; slug: string; set: boolean };
  refresh: RefreshReport;
}

export interface RunSeedOptions {
  /**
   * The app database (`db` of `@/lib/db`). The index and social services write through that
   * singleton, so any other handle is refused rather than seeding two databases by halves.
   */
  db: Database;
  /** Already loaded seed data (default: `loadSeedData()`). */
  data?: SeedData;
  log?: SeedLogger;
  now?: () => Date;
}

/** Runs every seed step in order; see the module comment. */
export async function runSeed(options: RunSeedOptions): Promise<SeedReport> {
  const { db } = options;
  if (db !== appDb) {
    throw new Error("[seed] runSeed needs the app database of @/lib/db (DATABASE_URL).");
  }
  const log = options.log ?? (() => undefined);
  const now = options.now ?? (() => new Date());
  const started = performance.now();

  const data = options.data ?? loadSeedData();
  log(
    `[seed] Loaded ${data.universe.length} universe files, ${data.indices.length} example indices, ${data.users.length} accounts`,
  );

  const reference = await seedReferenceData(db, data, log);
  const accounts = await seedAccounts(db, data.users, now());
  const examples = await seedExampleIndices(
    db,
    data.indices,
    accounts.ids,
    reference.securityIds,
    log,
  );
  const ownerOf = new Map(
    data.indices.map(({ data: index }) => [
      index.slug,
      required(accounts.ids, index.creator, "sample account"),
    ]),
  );
  const community = await seedCommunity(db, accounts.ids, examples.ids, ownerOf, now());
  const demo = await seedDemoAccount(db, accounts.ids, examples.ids);

  const date = toISODate(now());
  const [featured] = await db
    .select({ date: indexOfTheDay.date })
    .from(indexOfTheDay)
    .where(eq(indexOfTheDay.date, date))
    .limit(1);
  const pickId = examples.ids.get(SEED_INDEX_OF_THE_DAY.slug);
  const setPick = !featured && pickId !== undefined;
  if (setPick) {
    const ok = await setEditorialIndexOfTheDay({
      date,
      indexId: pickId,
      blurb: SEED_INDEX_OF_THE_DAY.blurb,
    });
    if (!ok) throw new Error(`[seed] Could not set the Index of the Day for ${date}.`);
  }

  const refresh = await refreshAllIndices({ onlyStale: true });
  if (refresh.failed.length > 0) {
    throw new Error(`[seed] Index computation failed: ${JSON.stringify(refresh.failed)}`);
  }

  return {
    durationMs: Math.round(performance.now() - started),
    inserted: {
      exchanges: reference.exchanges,
      securities: reference.securities,
      benchmarks: reference.benchmarks,
      accounts: accounts.created,
    },
    distinctSecurities: reference.distinctSecurities,
    conflicts: reference.conflicts,
    examples: { created: examples.created, existing: examples.existing },
    community,
    demo,
    indexOfTheDay: { date, slug: SEED_INDEX_OF_THE_DAY.slug, set: setPick },
    refresh,
  };
}

/** Row count of every table (migrations bookkeeping excluded), by table name. */
export async function countRows(db: Database): Promise<Record<string, number>> {
  const tables = await db.all<{ name: string }>(
    sql`select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '__drizzle%' order by name`,
  );
  const counts: Record<string, number> = {};
  for (const { name } of tables) {
    const [row] = await db.all<{ n: number }>(sql.raw(`select count(*) as n from "${name}"`));
    counts[name] = Number(row?.n ?? 0);
  }
  return counts;
}

export interface ExampleIndexSummary {
  slug: string;
  name: string;
  effectiveStart: string | null;
  asOf: string | null;
  value: number | null;
  constituents: number | null;
}

/** Effective start, last value and constituent count of the given indices (from `index_stats`). */
export async function summarizeIndices(
  db: Database,
  slugs: readonly string[],
): Promise<ExampleIndexSummary[]> {
  if (slugs.length === 0) return [];
  const rows = await db
    .select({
      slug: indices.slug,
      name: indices.name,
      effectiveStart: indexStats.effectiveStart,
      asOf: indexStats.asOf,
      value: indexStats.value,
      constituents: indexStats.constituentsCount,
    })
    .from(indices)
    .leftJoin(indexStats, eq(indexStats.indexId, indices.id))
    .where(inArray(indices.slug, [...slugs]))
    .orderBy(indices.slug);
  return rows.map((row) => ({
    slug: row.slug,
    name: row.name,
    effectiveStart: row.effectiveStart ?? null,
    asOf: row.asOf ?? null,
    value: row.value ?? null,
    constituents: row.constituents ?? null,
  }));
}
