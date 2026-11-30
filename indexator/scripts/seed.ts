/**
 * Seeds the database in `DATABASE_URL` with reference data, sample accounts, the example indices
 * and a small sample community (see `src/lib/seed/index.ts`). Idempotent: a second run inserts
 * nothing. Run the migrations first:
 *
 *   npm run db:seed     seed an up-to-date database
 *   npm run db:setup    migrate, then seed
 *   npm run db:reset    delete the local database file, migrate, seed
 */

import "./load-env";

import { client, db, dbReady } from "@/lib/db";
import { countRows, runSeed, summarizeIndices } from "@/lib/seed";

async function main(): Promise<void> {
  await dbReady;
  const report = await runSeed({ db, log: (line) => console.log(line) });

  const { inserted, examples, community, demo, indexOfTheDay, refresh } = report;
  console.log(
    `[seed] Inserted ${inserted.exchanges} exchanges, ${inserted.securities} securities (${report.distinctSecurities} in the seed files), ${inserted.benchmarks} benchmarks, ${inserted.accounts} accounts.`,
  );
  if (report.conflicts.length > 0) {
    console.log(`[seed] ${report.conflicts.length} security records disagreed (logged above).`);
  }
  console.log(
    `[seed] Examples: ${examples.created.length} created, ${examples.existing.length} already there. Community: ${community.reactions} reactions, ${community.comments} comments, ${community.collections} public collections, ${community.viewDays} view counters.`,
  );
  console.log(
    `[seed] Demo account: private index /i/${demo.privateIndexSlug}, one draft, one private collection.`,
  );
  console.log(
    `[seed] Index of the Day ${indexOfTheDay.date}: ${indexOfTheDay.set ? `set to ${indexOfTheDay.slug}` : "already chosen"}.`,
  );
  console.log(
    `[seed] Indices: ${refresh.computed} computed, ${refresh.fresh} fresh, ${refresh.noData} without data.`,
  );

  console.table(await summarizeIndices(db, [...examples.created, ...examples.existing]));
  console.table(await countRows(db));
  console.log(`[seed] Done in ${(report.durationMs / 1000).toFixed(1)} s.`);
}

main()
  .catch((error: unknown) => {
    console.error("[seed] Seeding failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => client.close());
