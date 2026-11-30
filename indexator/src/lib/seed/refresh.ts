/**
 * The scheduled refresh shared by `scripts/refresh.ts` and `GET|POST /api/cron/refresh`:
 * 1. market data for every active security (`refreshMarketData`; a no-op for the demo provider),
 * 2. index values and stats (`refreshAllIndices`; only stale ones with the demo provider, all of
 *    them after a remote refresh, whose bars may have been revised),
 * 3. today's Index of the Day (the first call for a date stores the pick),
 * 4. housekeeping: expired sessions and old rate-limit windows.
 * Each step is isolated: a failure is reported and the remaining steps still run.
 */

import "server-only";

import { pruneRateLimits } from "@/lib/auth/rate-limit";
import { deleteExpiredSessions } from "@/lib/auth/sessions";
import { env } from "@/lib/config/env";
import { refreshAllIndices, type RefreshReport as IndexRefreshReport } from "@/lib/indices";
import { withWriteLock } from "@/lib/indices/write-lock";
import {
  createProvider,
  listActiveSecurityRefs,
  refreshMarketData,
  type RefreshReport as MarketRefreshReport,
} from "@/lib/market";
import { getIndexOfTheDay } from "@/lib/social";
import { toISODate } from "@/lib/utils/dates";

/** Rate-limit windows that started longer ago than this are dropped (the longest window is 1 h). */
export const RATE_LIMIT_RETENTION_MS = 24 * 60 * 60 * 1000;

export interface ScheduledRefreshReport {
  ok: boolean;
  startedAt: string;
  durationMs: number;
  market:
    | (Pick<MarketRefreshReport, "provider" | "skipped" | "latestTradingDate"> & {
        securities: { refreshed: number; failed: number };
        fx: { refreshed: number; failed: number };
      })
    | null;
  indices: IndexRefreshReport | null;
  indexOfTheDay: { date: string; slug: string | null; source: string | null } | null;
  housekeeping: { expiredSessions: number; prunedRateLimits: number } | null;
  errors: { step: string; error: string }[];
}

const RUN_KEY = Symbol.for("indexator.seed.scheduledRefresh");
type RunStore = Record<symbol, Promise<ScheduledRefreshReport> | undefined>;

async function refreshOnce(now: Date): Promise<ScheduledRefreshReport> {
  const started = performance.now();
  const errors: ScheduledRefreshReport["errors"] = [];
  async function step<T>(name: string, work: () => Promise<T>): Promise<T | null> {
    try {
      return await work();
    } catch (error) {
      errors.push({ step: name, error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }

  const market = await step("market", async () => {
    const report = await refreshMarketData({
      provider: createProvider(env.MARKET_DATA_PROVIDER),
      securities: await listActiveSecurityRefs(),
      now: () => now,
    });
    for (const failure of [...report.securities.failed, ...report.fx.failed]) {
      errors.push({ step: "market", error: `${failure.key}: ${failure.code} ${failure.message}` });
    }
    return {
      provider: report.provider,
      skipped: report.skipped,
      latestTradingDate: report.latestTradingDate,
      securities: {
        refreshed: report.securities.refreshed,
        failed: report.securities.failed.length,
      },
      fx: { refreshed: report.fx.refreshed, failed: report.fx.failed.length },
    };
  });

  const indices = await step("indices", async () => {
    const report = await refreshAllIndices({ onlyStale: market?.skipped ?? true });
    for (const failure of report.failed) {
      errors.push({ step: "indices", error: `${failure.indexId}: ${failure.error}` });
    }
    return report;
  });

  const date = toISODate(now);
  const indexOfTheDay = await step("indexOfTheDay", async () => {
    const pick = await getIndexOfTheDay(date);
    return { date, slug: pick?.index.slug ?? null, source: pick?.source ?? null };
  });

  const housekeeping = await step("housekeeping", () =>
    withWriteLock(async () => ({
      expiredSessions: await deleteExpiredSessions(now),
      prunedRateLimits: await pruneRateLimits(new Date(now.getTime() - RATE_LIMIT_RETENTION_MS)),
    })),
  );

  return {
    ok: errors.length === 0,
    startedAt: now.toISOString(),
    durationMs: Math.round(performance.now() - started),
    market,
    indices,
    indexOfTheDay,
    housekeeping,
    errors,
  };
}

/**
 * Runs the scheduled refresh. A call while a run is in progress in this process joins that run
 * instead of starting a second one.
 */
export function runScheduledRefresh(options: { now?: Date } = {}): Promise<ScheduledRefreshReport> {
  const store = globalThis as unknown as RunStore;
  const running = store[RUN_KEY];
  if (running) return running;
  const run = refreshOnce(options.now ?? new Date()).finally(() => {
    store[RUN_KEY] = undefined;
  });
  store[RUN_KEY] = run;
  return run;
}
