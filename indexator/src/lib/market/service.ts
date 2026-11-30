/**
 * `MarketDataService`: the app-facing market-data API on top of one provider (cached in the
 * database when the provider is remote). See `MarketDataService` in `./types` for the contract.
 */

import { db as defaultDb, type DbExecutor } from "@/lib/db";
import { addDays } from "@/lib/utils/dates";

import { getBenchmarkById } from "./benchmarks";
import { createCachedProvider, mapWithConcurrency } from "./store";
import {
  isMarketDataError,
  type BenchmarkSeries,
  type ConstituentSeries,
  type DailyBar,
  type DataProvenance,
  type DateRange,
  type FxPoint,
  type IntradayPoint,
  type ISODate,
  type MarketDataProvider,
  type MarketDataService,
  type Quote,
  type SecurityRef,
} from "./types";

/** Calendar days of bars fetched to find the latest and previous close for a quote. */
const QUOTE_LOOKBACK_DAYS = 14;
/** FX history starts this many days before a range so the first price always has a rate to forward-fill from. */
const FX_LEAD_DAYS = 10;

export interface MarketDataServiceOptions {
  provider: MarketDataProvider;
  db?: DbExecutor;
  /** Clock override for scripts and tests. */
  now?: () => Date;
  /** Securities fetched in parallel from a remote provider. Default 4. */
  concurrency?: number;
}

function isConfigurationError(error: unknown): boolean {
  return isMarketDataError(error) && error.code === "UNAUTHORIZED";
}

/** Rate on or before each date (forward-filled); `null` before the first rate. */
function rateLookup(points: FxPoint[]): (date: ISODate) => number | null {
  let index = -1;
  return (date) => {
    while (index + 1 < points.length && points[index + 1].date <= date) index++;
    return index >= 0 ? points[index].rate : null;
  };
}

export function createMarketDataService(options: MarketDataServiceOptions): MarketDataService {
  const db = options.db ?? defaultDb;
  const provider = createCachedProvider(options.provider, { db, now: options.now });
  const { info } = provider;
  const concurrency = info.isDemo ? Number.POSITIVE_INFINITY : (options.concurrency ?? 4);

  /** Runs `fn` per security; a failure (other than a configuration error) yields `undefined`. */
  async function perSecurity<T>(
    secs: SecurityRef[],
    what: string,
    fn: (sec: SecurityRef) => Promise<T>,
  ): Promise<(T | undefined)[]> {
    return mapWithConcurrency(
      secs,
      Math.min(concurrency, Math.max(secs.length, 1)),
      async (sec) => {
        try {
          return await fn(sec);
        } catch (error) {
          if (isConfigurationError(error)) throw error;
          console.warn(`[market] ${info.id}: no ${what} for ${sec.symbol}:`, error);
          return undefined;
        }
      },
    );
  }

  async function getBars(secs: SecurityRef[], range: DateRange): Promise<Map<string, DailyBar[]>> {
    const results = await perSecurity(secs, "bars", (sec) => provider.getDailyBars(sec, range));
    const bars = new Map<string, DailyBar[]>();
    secs.forEach((sec, index) => {
      const series = results[index];
      if (series && series.length > 0) bars.set(sec.id, series);
    });
    return bars;
  }

  async function getShares(secs: SecurityRef[]): Promise<(number | null)[]> {
    if (!info.capabilities.marketCap) return secs.map(() => null);
    const shares = await perSecurity(secs, "shares outstanding", (sec) =>
      provider.getSharesOutstanding(sec),
    );
    return shares.map((value) => value ?? null);
  }

  async function fxSeries(from: string, to: string, range: DateRange): Promise<FxPoint[] | null> {
    try {
      return await provider.getFxSeries(from, to, {
        from: addDays(range.from, -FX_LEAD_DAYS),
        to: range.to,
      });
    } catch (error) {
      if (isConfigurationError(error)) throw error;
      console.warn(`[market] ${info.id}: no FX ${from}/${to}:`, error);
      return null;
    }
  }

  function provenance(asOf?: ISODate | null): DataProvenance {
    return {
      source: info.name,
      isDemo: info.isDemo,
      asOf: asOf ?? null,
      delayMinutes: info.delayMinutes,
    };
  }

  return {
    info,

    latestTradingDate: (now) => provider.latestTradingDate(now ?? options.now?.()),

    getBars,

    async getQuotes(secs) {
      const latest = await provider.latestTradingDate(options.now?.());
      const [bars, shares] = await Promise.all([
        getBars(secs, { from: addDays(latest, -QUOTE_LOOKBACK_DAYS), to: latest }),
        getShares(secs),
      ]);
      const quotes = new Map<string, Quote>();
      secs.forEach((sec, index) => {
        const series = bars.get(sec.id);
        if (!series) return;
        const last = series[series.length - 1];
        // A security's first trading day has no previous close; it shows as unchanged.
        const previousClose = series.length > 1 ? series[series.length - 2].close : last.close;
        const change = last.close - previousClose;
        const shareCount = shares[index];
        quotes.set(sec.id, {
          securityId: sec.id,
          price: last.close,
          previousClose,
          change,
          changePct: previousClose > 0 ? change / previousClose : 0,
          currency: sec.currency,
          asOf: last.date,
          marketCap: shareCount != null ? shareCount * last.close : null,
        });
      });
      return quotes;
    },

    async getConstituentSeries(secs, range, indexCurrency) {
      const [bars, shares] = await Promise.all([getBars(secs, range), getShares(secs)]);
      const currencies = [...new Set(secs.map((sec) => sec.currency))].filter(
        (code) => code !== indexCurrency,
      );
      const fxByCurrency = new Map<string, FxPoint[] | null>();
      await mapWithConcurrency(
        currencies,
        Math.min(concurrency, Math.max(currencies.length, 1)),
        async (code) => {
          fxByCurrency.set(code, await fxSeries(code, indexCurrency, range));
        },
      );
      return secs.map((sec, index): ConstituentSeries => {
        const series: ConstituentSeries = {
          id: sec.id,
          label: sec.ticker,
          currency: sec.currency,
          prices: (bars.get(sec.id) ?? []).map(({ date, close, adjClose }) => ({
            date,
            close,
            adjClose,
          })),
          sharesOutstanding: shares[index],
        };
        const fx = fxByCurrency.get(sec.currency);
        if (fx) series.fx = fx;
        return series;
      });
    },

    async getIntraday(sec): Promise<IntradayPoint[] | null> {
      if (!info.capabilities.intraday || !provider.getIntraday) return null;
      try {
        return await provider.getIntraday(sec);
      } catch (error) {
        if (isConfigurationError(error)) throw error;
        console.warn(`[market] ${info.id}: no intraday for ${sec.symbol}:`, error);
        return null;
      }
    },

    async getBenchmarkSeries(benchmarkId, range, currency) {
      const benchmark = await getBenchmarkById(benchmarkId, db);
      if (!benchmark) return null;
      const { proxy } = benchmark;
      const ref: SecurityRef = {
        id: proxy.id,
        symbol: proxy.symbol,
        ticker: proxy.ticker,
        mic: proxy.mic,
        currency: proxy.currency,
        type: proxy.type,
        sizeTier: proxy.sizeTier,
        sector: proxy.company.sector,
        listedSince: proxy.listedSince,
      };
      const target = currency ?? proxy.currency;
      const bars = (await getBars([ref], range)).get(ref.id);
      if (!bars) return null;

      let points = bars.map(({ date, close, adjClose }) => ({ date, pr: close, tr: adjClose }));
      if (target !== proxy.currency) {
        const fx = await fxSeries(proxy.currency, target, range);
        if (!fx) return null;
        const rateOn = rateLookup(fx);
        points = points.flatMap((point) => {
          const rate = rateOn(point.date);
          return rate === null
            ? []
            : [{ date: point.date, pr: point.pr * rate, tr: point.tr * rate }];
        });
        if (points.length === 0) return null;
      }

      const series: BenchmarkSeries = {
        benchmarkId: benchmark.id,
        name: benchmark.name,
        shortName: benchmark.shortName,
        proxy: {
          securityId: proxy.id,
          symbol: proxy.symbol,
          ticker: proxy.ticker,
          name: proxy.company.name,
          currency: proxy.currency,
        },
        currency: target,
        points,
        provenance: provenance(points[points.length - 1].date),
      };
      return series;
    },

    provenance,
  };
}
