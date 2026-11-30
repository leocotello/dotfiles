/**
 * Runs the scheduled refresh once against `DATABASE_URL` (the same work as
 * `GET /api/cron/refresh`): market data, index values and stats, today's Index of the Day,
 * expired sessions and rate-limit windows. Prints the JSON report; exits 1 when a step failed.
 *
 *   npm run refresh
 */

import "./load-env";

import { client, dbReady } from "@/lib/db";
import { runScheduledRefresh } from "@/lib/seed/refresh";

async function main(): Promise<void> {
  await dbReady;
  const report = await runScheduledRefresh();
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
}

main()
  .catch((error: unknown) => {
    console.error("[refresh] Failed:", error);
    process.exitCode = 1;
  })
  .finally(() => client.close());
