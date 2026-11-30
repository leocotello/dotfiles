/**
 * Type contracts of the market-data layer (FINANCIAL DATA).
 *
 * A `MarketDataProvider` is the only way prices, shares outstanding and FX rates enter the app.
 * The default provider is the DEMO provider (deterministic synthetic prices); real adapters
 * implement the same interface. Anything derived from a provider carries a `DataProvenance` so the
 * UI can label demo, delayed and backtested figures honestly.
 */

import type { ConstituentSeries, FxPoint, IndexPoint, ISODate } from "../engine/types";

export type { ConstituentSeries, FxPoint, IndexPoint, ISODate } from "../engine/types";
export { MarketDataError, isMarketDataError, type MarketDataErrorCode } from "./errors";

export type SecurityType = "common" | "etf";

export type SizeTier = "mega" | "large" | "mid" | "small";

/** The minimum a provider needs to know about a security to serve data for it. */
export interface SecurityRef {
  /** `securities.id`. */
  id: string;
  /** Canonical `TICKER.MIC`, e.g. `AAPL.XNAS`. */
  symbol: string;
  /** Ticker as shown on its exchange, e.g. `PETR4`, `7203`. */
  ticker: string;
  /** ISO 10383 market identifier code of the listing venue, e.g. `XNAS`. */
  mic: string;
  /** Trading currency (ISO 4217). */
  currency: string;
  type: SecurityType;
  sizeTier: SizeTier;
  /** One of the 11 Indexator sectors. */
  sector: string;
  /** First trading day when known (only tracked for listings on/after 2018-01-01); no bars exist before it. */
  listedSince: ISODate | null;
}

/** One trading day, in the security's trading currency. */
export interface DailyBar {
  date: ISODate;
  /** Split-adjusted close. */
  close: number;
  /** Split- and dividend-adjusted close. */
  adjClose: number;
  volume: number | null;
}

export interface IntradayPoint {
  /** ISO 8601 date-time (UTC). */
  time: string;
  price: number;
}

export interface Quote {
  securityId: string;
  price: number;
  previousClose: number;
  /** `price - previousClose`. */
  change: number;
  /** Fraction, e.g. 0.012 = +1.2%. */
  changePct: number;
  currency: string;
  /** Trading date the price belongs to. */
  asOf: ISODate;
  /** In `currency`; `null` when shares outstanding are unknown. */
  marketCap: number | null;
}

export interface ProviderInfo {
  /** Stable id, matches `MARKET_DATA_PROVIDER` (e.g. `demo`). */
  id: string;
  name: string;
  /** `true` = synthetic, illustrative data. Every surface showing its figures must be labelled as demo. */
  isDemo: boolean;
  /** Publication delay of the freshest data in minutes; `null` = end-of-day only. */
  delayMinutes: number | null;
  /** One or two sentences for the "About the data" page. */
  description: string;
  /** Attribution line the provider's licence requires next to its data. */
  attribution: string;
  /** Redistribution / licensing constraints the product has to respect. */
  licenseNote: string;
  capabilities: {
    intraday: boolean;
    adjustedPrices: boolean;
    marketCap: boolean;
    fx: boolean;
  };
}

/** Inclusive on both ends. */
export interface DateRange {
  from: ISODate;
  to: ISODate;
}

export interface MarketDataProvider {
  info: ProviderInfo;
  /** Ascending by date, trading days only, within `range` (inclusive). Empty when none exist. */
  getDailyBars(sec: SecurityRef, range: DateRange): Promise<DailyBar[]>;
  /** Latest session's intraday path. Only present when `info.capabilities.intraday` is true. */
  getIntraday?(sec: SecurityRef): Promise<IntradayPoint[]>;
  /** Latest known share count; `null` when the provider does not have it. */
  getSharesOutstanding(sec: SecurityRef): Promise<number | null>;
  /**
   * Units of `to` per 1 unit of `from` (ISO 4217 codes), ascending by date within `range`.
   * `from === to` yields a constant rate of 1.
   */
  getFxSeries(from: string, to: string, range: DateRange): Promise<FxPoint[]>;
  /**
   * Most recent date for which daily bars are complete. `now` overrides the provider's clock
   * (scripts, tests, and Next.js code that has already read the request time).
   */
  latestTradingDate(now?: Date): Promise<ISODate>;
}

/** Where a displayed figure came from. Attached to anything shown in the UI. */
export interface DataProvenance {
  /** Provider name, e.g. "Indexator demo data". */
  source: string;
  isDemo: boolean;
  /** Date of the freshest data point behind the figure; `null` when there is no data. */
  asOf: ISODate | null;
  delayMinutes: number | null;
}

/**
 * A benchmark's ETF proxy as a pair of price series in the requested currency: `pr` from the
 * proxy's split-adjusted close, `tr` from its split- and dividend-adjusted close. Levels are raw
 * converted prices, not rebased: rebase both to the comparison's start date before plotting.
 */
export interface BenchmarkSeries {
  benchmarkId: string;
  name: string;
  shortName: string;
  /** The ETF that stands in for the index; the UI must say "tracked via <ticker> (ETF proxy)". */
  proxy: { securityId: string; symbol: string; ticker: string; name: string; currency: string };
  /** Currency of `points`. */
  currency: string;
  /** Ascending by date, trading days of the proxy only. */
  points: IndexPoint[];
  provenance: DataProvenance;
}

/**
 * The app-facing market-data API (`getMarketData()`): batched, cached where the provider is
 * remote, and isolated per security — a failing symbol is left out of a batch result instead of
 * failing it. Only a configuration problem (`UNAUTHORIZED`) is thrown for the whole batch.
 */
export interface MarketDataService {
  info: ProviderInfo;
  /** Most recent complete trading date (see `MarketDataProvider.latestTradingDate`). */
  latestTradingDate(now?: Date): Promise<ISODate>;
  /** Keyed by security id. A security with no data (or whose fetch failed) has no entry. */
  getBars(secs: SecurityRef[], range: DateRange): Promise<Map<string, DailyBar[]>>;
  /** Latest close vs the previous close, keyed by security id. Securities without bars have no entry. */
  getQuotes(secs: SecurityRef[]): Promise<Map<string, Quote>>;
  /**
   * Engine-ready inputs, one per requested security in the same order: prices, FX into
   * `indexCurrency` (omitted for same-currency constituents) and shares outstanding. A security
   * without data gets empty `prices`, so the engine reports it instead of silently dropping it.
   */
  getConstituentSeries(
    secs: SecurityRef[],
    range: DateRange,
    indexCurrency: string,
  ): Promise<ConstituentSeries[]>;
  /** Latest session's intraday path; `null` when the provider has no intraday capability. */
  getIntraday(sec: SecurityRef): Promise<IntradayPoint[] | null>;
  /** `null` when the benchmark does not exist or its proxy has no data in `range`. */
  getBenchmarkSeries(
    benchmarkId: string,
    range: DateRange,
    currency?: string,
  ): Promise<BenchmarkSeries | null>;
  /** Provenance to attach to a figure whose freshest data point is `asOf`. */
  provenance(asOf?: ISODate | null): DataProvenance;
}
