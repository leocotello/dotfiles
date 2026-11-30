/**
 * Database cache for REMOTE market-data providers (`daily_bars`, `fx_rates`,
 * `security_fundamentals`). The demo provider computes everything in memory and never comes here.
 *
 * - **Read-through.** `createCachedProvider(remote)` returns a `MarketDataProvider` that answers
 *   from the database and fetches only the missing head (before the first cached date) and tail
 *   (after the last cached date) of a requested range. Gaps in the middle are holidays: the
 *   remote already returned everything it had for that stretch.
 * - **Staleness.** The tail is re-checked at most every `tailRecheckMs` per series (in-process
 *   memory), so a holiday on one exchange does not trigger a fetch on every request. A head the
 *   remote had no data for (pre-listing) is remembered for the life of the process. Shares
 *   outstanding are refetched when older than `fundamentalsMaxAgeDays`.
 * - **Failures.** If the remote fails while cached rows exist, the cached rows are served (and
 *   the error logged); `UNAUTHORIZED` is always rethrown because it is a configuration problem.
 * - **Refresh.** `refreshMarketData()` brings every given security (and FX against USD) up to
 *   date for the cron / refresh script, isolating failures per security.
 */

import { and, asc, eq, gte, lte, sql } from "drizzle-orm";

import {
  db as defaultDb,
  dailyBars,
  fxRates,
  securityFundamentals,
  type DbExecutor,
} from "@/lib/db";
import { withWriteLock } from "@/lib/db/write-lock";
import { addDays, diffInDays, maxISODate, minISODate, toISODate } from "@/lib/utils/dates";

import {
  isMarketDataError,
  type DailyBar,
  type DateRange,
  type FxPoint,
  type ISODate,
  type MarketDataErrorCode,
  type MarketDataProvider,
  type SecurityRef,
} from "./types";

/** Earliest date any market data is kept for. */
export const MARKET_HISTORY_START: ISODate = "2018-01-02";

/** A cached series whose first row is this close to the requested start counts as covered (holidays). */
const HEAD_TOLERANCE_DAYS = 5;
const UPSERT_BATCH_SIZE = 400;
const LATEST_DATE_TTL_MS = 10 * 60_000;

export interface CacheOptions {
  db?: DbExecutor;
  now?: () => Date;
  /** Minimum time between two tail fetches of the same series. Default 6 hours. */
  tailRecheckMs?: number;
  /** Shares outstanding older than this are refetched. Default 7 days. */
  fundamentalsMaxAgeDays?: number;
}

interface Coverage {
  /** The remote has been asked for everything from this date onwards (head is settled). */
  headFrom?: ISODate;
  /** The remote has been asked for everything up to this date… */
  tailTo?: ISODate;
  /** …at this time (ms). */
  tailCheckedAt?: number;
}

export async function upsertDailyBars(
  db: DbExecutor,
  securityId: string,
  bars: DailyBar[],
  source: string,
): Promise<void> {
  for (let i = 0; i < bars.length; i += UPSERT_BATCH_SIZE) {
    const rows = bars.slice(i, i + UPSERT_BATCH_SIZE).map((bar) => ({
      securityId,
      date: bar.date,
      close: bar.close,
      adjClose: bar.adjClose,
      volume: bar.volume,
      source,
    }));
    await withWriteLock(() =>
      db
        .insert(dailyBars)
        .values(rows)
        .onConflictDoUpdate({
          target: [dailyBars.securityId, dailyBars.date],
          set: {
            close: sql`excluded.close`,
            adjClose: sql`excluded.adj_close`,
            volume: sql`excluded.volume`,
            source: sql`excluded.source`,
          },
        }),
    );
  }
}

export async function upsertFxRates(
  db: DbExecutor,
  base: string,
  quote: string,
  points: FxPoint[],
  source: string,
): Promise<void> {
  for (let i = 0; i < points.length; i += UPSERT_BATCH_SIZE) {
    const rows = points
      .slice(i, i + UPSERT_BATCH_SIZE)
      .map((point) => ({ base, quote, date: point.date, rate: point.rate, source }));
    await withWriteLock(() =>
      db
        .insert(fxRates)
        .values(rows)
        .onConflictDoUpdate({
          target: [fxRates.base, fxRates.quote, fxRates.date],
          set: { rate: sql`excluded.rate`, source: sql`excluded.source` },
        }),
    );
  }
}

/**
 * Wraps a remote provider with the database cache. Returns `remote` itself for a demo provider,
 * whose data must never be persisted.
 */
export function createCachedProvider(
  remote: MarketDataProvider,
  options: CacheOptions = {},
): MarketDataProvider {
  if (remote.info.isDemo) return remote;

  const db = options.db ?? defaultDb;
  const clock = options.now ?? (() => new Date());
  const tailRecheckMs = options.tailRecheckMs ?? 6 * 3_600_000;
  const fundamentalsMaxAgeDays = options.fundamentalsMaxAgeDays ?? 7;
  const source = remote.info.id;
  const coverage = new Map<string, Coverage>();
  let latestCache: { value: ISODate; at: number; day: ISODate } | null = null;

  async function latestTradingDate(now?: Date): Promise<ISODate> {
    if (now) return remote.latestTradingDate(now);
    const current = clock();
    const day = toISODate(current);
    if (
      latestCache &&
      latestCache.day === day &&
      current.getTime() - latestCache.at < LATEST_DATE_TTL_MS
    ) {
      return latestCache.value;
    }
    const value = await remote.latestTradingDate(current);
    latestCache = { value, at: current.getTime(), day };
    return value;
  }

  /**
   * Generic read-through over one cached series: works out which head/tail ranges to fetch,
   * fetches and stores them, and returns the cached rows for the range.
   */
  async function readThrough<T extends { date: ISODate }>(args: {
    key: string;
    range: DateRange;
    select: (range: DateRange) => Promise<T[]>;
    fetch: (range: DateRange) => Promise<T[]>;
    store: (rows: T[]) => Promise<void>;
  }): Promise<T[]> {
    const { key, range } = args;
    if (range.to < range.from) return [];
    const cached = await args.select(range);
    const state = coverage.get(key) ?? {};
    const nowMs = clock().getTime();
    const missing: { range: DateRange; part: "head" | "tail" | "all" }[] = [];

    if (cached.length === 0) {
      const headSettled = state.headFrom !== undefined && state.headFrom <= range.from;
      const tailFresh =
        state.tailTo !== undefined &&
        state.tailTo >= range.to &&
        nowMs - (state.tailCheckedAt ?? 0) < tailRecheckMs;
      if (!(headSettled && tailFresh)) missing.push({ range, part: "all" });
    } else {
      const first = cached[0].date;
      const last = cached[cached.length - 1].date;
      const headSettled =
        diffInDays(range.from, first) <= HEAD_TOLERANCE_DAYS ||
        (state.headFrom !== undefined && state.headFrom <= range.from);
      if (!headSettled)
        missing.push({ range: { from: range.from, to: addDays(first, -1) }, part: "head" });
      const tailFresh =
        last >= range.to ||
        (state.tailTo !== undefined &&
          state.tailTo >= range.to &&
          nowMs - (state.tailCheckedAt ?? 0) < tailRecheckMs);
      if (!tailFresh)
        missing.push({ range: { from: addDays(last, 1), to: range.to }, part: "tail" });
    }

    if (missing.length === 0) return cached;

    try {
      for (const gap of missing) {
        const rows = await args.fetch(gap.range);
        if (rows.length > 0) await args.store(rows);
        const next = coverage.get(key) ?? {};
        if (gap.part !== "tail") {
          next.headFrom = next.headFrom
            ? minISODate(next.headFrom, gap.range.from)
            : gap.range.from;
        }
        if (gap.part !== "head") {
          next.tailTo = next.tailTo ? maxISODate(next.tailTo, gap.range.to) : gap.range.to;
          next.tailCheckedAt = nowMs;
        }
        coverage.set(key, next);
      }
    } catch (error) {
      if (cached.length === 0 || (isMarketDataError(error) && error.code === "UNAUTHORIZED"))
        throw error;
      console.warn(`[market] ${source}: serving cached ${key} after a failed refresh:`, error);
      return cached;
    }
    return args.select(range);
  }

  async function clampRange(range: DateRange, sec?: SecurityRef): Promise<DateRange> {
    const latest = await latestTradingDate();
    const starts = [range.from, MARKET_HISTORY_START];
    if (sec?.listedSince) starts.push(sec.listedSince);
    return { from: maxISODate(starts[0], ...starts.slice(1)), to: minISODate(range.to, latest) };
  }

  const cached: MarketDataProvider = {
    info: remote.info,
    latestTradingDate,

    async getDailyBars(sec, requested) {
      const range = await clampRange(requested, sec);
      return readThrough<DailyBar>({
        key: `bars:${sec.id}`,
        range,
        select: async ({ from, to }) =>
          db
            .select({
              date: dailyBars.date,
              close: dailyBars.close,
              adjClose: dailyBars.adjClose,
              volume: dailyBars.volume,
            })
            .from(dailyBars)
            .where(
              and(
                eq(dailyBars.securityId, sec.id),
                gte(dailyBars.date, from),
                lte(dailyBars.date, to),
              ),
            )
            .orderBy(asc(dailyBars.date)),
        fetch: (gap) => remote.getDailyBars(sec, gap),
        store: (rows) => upsertDailyBars(db, sec.id, rows, source),
      });
    },

    async getSharesOutstanding(sec) {
      const today = toISODate(clock());
      const [row] = await db
        .select()
        .from(securityFundamentals)
        .where(eq(securityFundamentals.securityId, sec.id));
      if (row && diffInDays(row.asOf, today) <= fundamentalsMaxAgeDays)
        return row.sharesOutstanding;
      try {
        const shares = await remote.getSharesOutstanding(sec);
        const values = {
          securityId: sec.id,
          sharesOutstanding: shares,
          marketCap: null,
          currency: sec.currency,
          asOf: today,
          source,
        };
        await withWriteLock(() =>
          db
            .insert(securityFundamentals)
            .values(values)
            .onConflictDoUpdate({ target: securityFundamentals.securityId, set: values }),
        );
        return shares;
      } catch (error) {
        if (!row || (isMarketDataError(error) && error.code === "UNAUTHORIZED")) throw error;
        console.warn(`[market] ${source}: serving cached shares of ${sec.symbol}:`, error);
        return row.sharesOutstanding;
      }
    },

    async getFxSeries(from, to, requested) {
      const range = await clampRange(requested);
      if (from === to) return remote.getFxSeries(from, to, range);
      return readThrough<FxPoint>({
        key: `fx:${from}/${to}`,
        range,
        select: async (gap) =>
          db
            .select({ date: fxRates.date, rate: fxRates.rate })
            .from(fxRates)
            .where(
              and(
                eq(fxRates.base, from),
                eq(fxRates.quote, to),
                gte(fxRates.date, gap.from),
                lte(fxRates.date, gap.to),
              ),
            )
            .orderBy(asc(fxRates.date)),
        fetch: (gap) => remote.getFxSeries(from, to, gap),
        store: (rows) => upsertFxRates(db, from, to, rows, source),
      });
    },
  };
  if (remote.getIntraday) {
    const getIntraday = remote.getIntraday.bind(remote);
    cached.getIntraday = (sec) => getIntraday(sec);
  }
  return cached;
}

export interface RefreshFailure {
  /** Security symbol or FX pair (`EUR/USD`). */
  key: string;
  code: MarketDataErrorCode | "UNKNOWN";
  message: string;
}

export interface RefreshReport {
  provider: string;
  /** `true` for the demo provider, which has nothing to store. */
  skipped: boolean;
  latestTradingDate: ISODate | null;
  securities: { refreshed: number; failed: RefreshFailure[] };
  fx: { refreshed: number; failed: RefreshFailure[] };
}

function toFailure(key: string, error: unknown): RefreshFailure {
  return {
    key,
    code: isMarketDataError(error) ? error.code : "UNKNOWN",
    message: error instanceof Error ? error.message : String(error),
  };
}

/** Runs `fn` over `items` with at most `limit` in flight; results keep the input order. */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * Brings the cache up to date: daily bars from each security's first cached (or listing) date
 * through the latest trading date, shares outstanding, and FX of every `currencies` entry
 * against USD. One failing security or pair never stops the others; every failure is reported.
 * A configuration error (`UNAUTHORIZED`, or the latest trading date being unavailable) is thrown.
 */
export async function refreshMarketData(args: {
  provider: MarketDataProvider;
  securities: SecurityRef[];
  currencies?: string[];
  db?: DbExecutor;
  now?: () => Date;
  concurrency?: number;
}): Promise<RefreshReport> {
  const { provider } = args;
  const report: RefreshReport = {
    provider: provider.info.id,
    skipped: provider.info.isDemo,
    latestTradingDate: null,
    securities: { refreshed: 0, failed: [] },
    fx: { refreshed: 0, failed: [] },
  };
  if (provider.info.isDemo) return report;

  const cached = createCachedProvider(provider, { db: args.db, now: args.now, tailRecheckMs: 0 });
  const latest = await cached.latestTradingDate();
  report.latestTradingDate = latest;
  const range: DateRange = { from: MARKET_HISTORY_START, to: latest };
  const concurrency = args.concurrency ?? 4;

  await mapWithConcurrency(args.securities, concurrency, async (sec) => {
    try {
      await cached.getDailyBars(sec, range);
      await cached.getSharesOutstanding(sec);
      report.securities.refreshed++;
    } catch (error) {
      if (isMarketDataError(error) && error.code === "UNAUTHORIZED") throw error;
      report.securities.failed.push(toFailure(sec.symbol, error));
    }
  });

  const currencies = [...new Set(args.currencies ?? [])].filter((code) => code !== "USD");
  await mapWithConcurrency(currencies, concurrency, async (currency) => {
    try {
      await cached.getFxSeries(currency, "USD", range);
      report.fx.refreshed++;
    } catch (error) {
      if (isMarketDataError(error) && error.code === "UNAUTHORIZED") throw error;
      report.fx.failed.push(toFailure(`${currency}/USD`, error));
    }
  });

  return report;
}
