/**
 * Market overview: the latest close-to-close move of a set of benchmarks, each tracked through
 * its ETF proxy, plus a short price history for a sparkline. Viewer-independent.
 */

import { db as defaultDb, type DbExecutor } from "@/lib/db";
import { addDays } from "@/lib/utils/dates";
import { trendOf } from "@/lib/utils/format";

import { listBenchmarks } from "./benchmarks";
import type { DataProvenance, ISODate, MarketDataService } from "./types";

/** Calendar days of history behind each sparkline (about three months of trading days). */
export const MARKET_OVERVIEW_HISTORY_DAYS = 91;

export interface MarketOverviewItem {
  /** Benchmark id (`sp500`). */
  id: string;
  name: string;
  shortName: string;
  region: string;
  /** The ETF whose prices stand in for the benchmark; always name it next to the figures. */
  proxy: { ticker: string; symbol: string; name: string; currency: string };
  /** Trading date of `close`. */
  asOf: ISODate;
  /** The proxy's latest close, in `proxy.currency` (price, not dividend-adjusted). */
  close: number;
  /** Close-to-close price change of the latest trading day (fraction); `null` with a single bar. */
  change1d: number | null;
  /** Closes of the last `MARKET_OVERVIEW_HISTORY_DAYS` calendar days, oldest first. */
  sparkline: number[];
}

export interface MarketOverview {
  /** Latest trading date among the items; `null` when none has data. */
  asOf: ISODate | null;
  /** In the requested order; benchmarks without data in the window are left out. */
  items: MarketOverviewItem[];
  /** How many items rose / fell / were unchanged on the latest day, as the change is displayed (2 decimals). */
  up: number;
  down: number;
  flat: number;
  provenance: DataProvenance;
}

export interface MarketOverviewOptions {
  db?: DbExecutor;
  now?: Date;
}

/**
 * Builds the overview for `benchmarkIds` (unknown ids are skipped). Reads the clock through
 * `service.latestTradingDate(now)`, so call it at request time.
 */
export async function buildMarketOverview(
  service: MarketDataService,
  benchmarkIds: readonly string[],
  options: MarketOverviewOptions = {},
): Promise<MarketOverview> {
  const db = options.db ?? defaultDb;
  const latest = await service.latestTradingDate(options.now);
  const range = { from: addDays(latest, -MARKET_OVERVIEW_HISTORY_DAYS), to: latest };
  const known = new Map((await listBenchmarks(db)).map((benchmark) => [benchmark.id, benchmark]));
  const wanted = benchmarkIds.flatMap((id) => {
    const benchmark = known.get(id);
    return benchmark ? [benchmark] : [];
  });

  const series = await Promise.all(
    wanted.map((benchmark) => service.getBenchmarkSeries(benchmark.id, range)),
  );

  const items: MarketOverviewItem[] = [];
  wanted.forEach((benchmark, position) => {
    const points = series[position]?.points;
    if (!points || points.length === 0) return;
    const last = points[points.length - 1];
    const previous = points.length > 1 ? points[points.length - 2] : null;
    items.push({
      id: benchmark.id,
      name: benchmark.name,
      shortName: benchmark.shortName,
      region: benchmark.region,
      proxy: {
        ticker: benchmark.proxy.ticker,
        symbol: benchmark.proxy.symbol,
        name: benchmark.proxy.company.name,
        currency: benchmark.proxy.currency,
      },
      asOf: last.date,
      close: last.pr,
      change1d: previous && previous.pr > 0 ? last.pr / previous.pr - 1 : null,
      sparkline: points.map((point) => point.pr),
    });
  });

  const trends = items.filter((item) => item.change1d !== null).map((item) => trendOf(item.change1d));
  const asOf = items.reduce<ISODate | null>(
    (latestSeen, item) => (latestSeen === null || item.asOf > latestSeen ? item.asOf : latestSeen),
    null,
  );
  return {
    asOf,
    items,
    up: trends.filter((trend) => trend === "up").length,
    down: trends.filter((trend) => trend === "down").length,
    flat: trends.filter((trend) => trend === "flat").length,
    provenance: service.provenance(asOf),
  };
}
