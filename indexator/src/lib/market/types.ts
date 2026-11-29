/**
 * Type contracts of the market-data layer (FINANCIAL DATA).
 *
 * A `MarketDataProvider` is the only way prices, shares outstanding and FX rates enter the app.
 * The default provider is the DEMO provider (deterministic synthetic prices); real adapters
 * implement the same interface. Anything derived from a provider carries a `DataProvenance` so the
 * UI can label demo, delayed and backtested figures honestly.
 */

import type { FxPoint, ISODate } from "../engine/types";

export type { FxPoint, ISODate } from "../engine/types";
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
  /** Most recent date for which daily bars are complete. */
  latestTradingDate(): Promise<ISODate>;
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
