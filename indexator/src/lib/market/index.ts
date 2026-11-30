/**
 * Market data (FINANCIAL DATA layer). Server-side; no Next.js imports, so it works from `tsx`
 * scripts as well as from the app.
 *
 *   import { getMarketData, getProviderInfo, listSecurities } from "@/lib/market";
 *
 * - `getProviderInfo()`  — synchronous, no IO: which provider is active and whether it is demo
 *                          data (drives the demo banner / `DataBadge`).
 * - `getMarketData()`    — the process-wide `MarketDataService`: `getBars`, `getQuotes`,
 *                          `getConstituentSeries` (engine-ready), `getIntraday`,
 *                          `getBenchmarkSeries`, `latestTradingDate(now?)`, `provenance(asOf?)`.
 *                          Remote providers are cached in the database; the demo provider is not.
 * - reference data       — `getSecurityBySymbol`, `getSecuritiesByIds`, `listSecurities`,
 *                          `getSecurityFacets`, `listBenchmarks`, `getBenchmarkById`,
 *                          `toSecurityRef`, `isSelectableForIndex` (only common stock can be a
 *                          constituent).
 * - scripts              — `refreshMarketData` (cron / refresh script), `listActiveSecurityRefs`,
 *                          `createMarketDataService` and `createProvider` for explicit wiring.
 * - `getMarketOverview()` — the home page's benchmark snapshot (1D change + 3-month sparkline per
 *                          ETF proxy). Reads the clock: call it at request time.
 *
 * Provider selection (`MARKET_DATA_PROVIDER`, default `demo`) fails loudly for an unknown id or a
 * missing API key; it never falls back to demo data silently.
 */

import "server-only";

import { env } from "@/lib/config/env";
import { MARKET_OVERVIEW_BENCHMARK_IDS } from "@/lib/domain/benchmarks";

import { createProvider, getProviderRegistration } from "./providers";
import { buildMarketOverview, type MarketOverview } from "./overview";
import { createMarketDataService } from "./service";
import type { MarketDataService, ProviderInfo } from "./types";

export * from "./types";
export {
  createProvider,
  getProviderRegistration,
  PROVIDER_REGISTRY,
  type ProviderFactoryOptions,
  type ProviderRegistration,
  type ProviderRegistry,
} from "./providers";
export {
  createDemoProvider,
  DEMO_ANCHOR_DATE,
  DEMO_HISTORY_START,
  DEMO_PROVIDER_INFO,
  demoLatestTradingDate,
  isDemoTradingDay,
  SIZE_TIER_BOUNDS_USD,
} from "./providers/demo";
export { createMarketDataService, type MarketDataServiceOptions } from "./service";
export {
  createCachedProvider,
  MARKET_HISTORY_START,
  refreshMarketData,
  type CacheOptions,
  type RefreshFailure,
  type RefreshReport,
} from "./store";
export {
  getSecuritiesByIds,
  getSecurityBySymbol,
  getSecurityFacets,
  isSelectableForIndex,
  listActiveSecurityRefs,
  listSecurities,
  toSecurityRef,
  type FacetCount,
  type SecurityFacets,
  type SecurityFilter,
  type SecurityListItem,
  type SecurityListResult,
} from "./securities";
export { getBenchmarkById, listBenchmarks, type BenchmarkListItem } from "./benchmarks";
export {
  buildMarketOverview,
  MARKET_OVERVIEW_HISTORY_DAYS,
  type MarketOverview,
  type MarketOverviewItem,
  type MarketOverviewOptions,
} from "./overview";

/** The active provider's description. Synchronous and IO-free. Throws for an unknown provider id. */
export function getProviderInfo(): ProviderInfo {
  return getProviderRegistration(env.MARKET_DATA_PROVIDER).info;
}

const SERVICE_KEY = Symbol.for("indexator.market.service");
type ServiceStore = Record<symbol, { id: string; service: MarketDataService } | undefined>;

/**
 * The process-wide market-data service for `MARKET_DATA_PROVIDER`. Cached on `globalThis` so
 * hot reloads and multiple server chunks share one in-memory cache.
 */
export function getMarketData(): MarketDataService {
  const store = globalThis as unknown as ServiceStore;
  const id = env.MARKET_DATA_PROVIDER;
  const existing = store[SERVICE_KEY];
  if (existing && existing.id === id) return existing.service;
  const service = createMarketDataService({ provider: createProvider(id) });
  store[SERVICE_KEY] = { id, service };
  return service;
}

/**
 * The latest move of `benchmarkIds` (default: the home page's `MARKET_OVERVIEW_BENCHMARK_IDS`)
 * through their ETF proxies, from the active provider. Viewer-independent, but it reads the clock
 * and carries no request-time marker: call it after a request-time read (`await connection()`).
 */
export function getMarketOverview(
  benchmarkIds: readonly string[] = MARKET_OVERVIEW_BENCHMARK_IDS,
): Promise<MarketOverview> {
  return buildMarketOverview(getMarketData(), benchmarkIds);
}
