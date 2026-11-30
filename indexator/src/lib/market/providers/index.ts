/**
 * Market-data provider registry, keyed by `MARKET_DATA_PROVIDER`.
 *
 * Only `demo` is registered today. A licensed adapter (Twelve Data is the researched candidate)
 * slots in as ONE new file in this folder that exports a `ProviderRegistration`, plus one line
 * in `PROVIDER_REGISTRY` — nothing else in the app changes, because everything reads market data
 * through `MarketDataService`, which caches remote providers in the database (`../store.ts`).
 *
 * Selection never falls back silently: an unknown id, or a remote provider whose API key is
 * missing, throws with the name of the variable to set. Mixing real and simulated data without
 * saying so would be an integrity bug.
 *
 * ## Adapter contract (what a real `MarketDataProvider` must guarantee)
 *
 * - **Symbols.** Map the canonical `TICKER.MIC` (`SecurityRef.ticker` + `.mic`) to the vendor's
 *   symbology per MIC, in a table inside the adapter (e.g. `XLON` → `<ticker>:LSE`,
 *   `XTKS` → `<ticker>:TSE`, `BVMF` → `<ticker>:BVMF`). A MIC the vendor does not cover must
 *   throw `MarketDataError("NOT_FOUND")` — never substitute another listing or a proxy.
 * - **Prices.** `close` = split-adjusted close; `adjClose` = split- and dividend-adjusted close.
 *   Both in the security's trading currency (`SecurityRef.currency`). Convert quotes the vendor
 *   gives in minor units (GBX pence on the LSE, ZAc in Johannesburg) to the major unit (GBP,
 *   ZAR) by dividing by 100. Bars are ascending, trading days only, inclusive of the range, and
 *   never include the current partial session.
 * - **FX.** `getFxSeries(from, to)` returns units of `to` per 1 unit of `from`; same-currency
 *   pairs are a constant 1.
 * - **Shares.** `getSharesOutstanding` returns the latest share count or `null` if unknown.
 * - **Errors.** Throw only `MarketDataError`: HTTP 401/403 or an invalid key → `UNAUTHORIZED`,
 *   429 or quota exhausted → `RATE_LIMITED`, unknown symbol or unsupported exchange →
 *   `NOT_FOUND`, timeouts / 5xx / network failures → `UNAVAILABLE`, unparseable or
 *   inconsistent payloads → `BAD_RESPONSE`. Pass the original error as `cause`.
 * - **Info.** `info.isDemo = false`, the real `delayMinutes`, and the exact `attribution` and
 *   `licenseNote` the vendor's terms require next to its data.
 */

import { env, marketDataApiKey, type Env } from "@/lib/config/env";

import type { MarketDataProvider, ProviderInfo } from "../types";
import { DEMO_PROVIDER_INFO, createDemoProvider } from "./demo";

export interface ProviderFactoryOptions {
  /** The provider's API key; present whenever `apiKeyEnvVar` is set. */
  apiKey?: string;
  /** Clock override, for scripts and tests. */
  now?: () => Date;
}

export interface ProviderRegistration {
  info: ProviderInfo;
  /** Environment variable holding the API key; omitted for providers that need none. */
  apiKeyEnvVar?: keyof Env & string;
  create(options: ProviderFactoryOptions): MarketDataProvider;
}

export type ProviderRegistry = Readonly<Record<string, ProviderRegistration>>;

export const PROVIDER_REGISTRY: ProviderRegistry = {
  demo: { info: DEMO_PROVIDER_INFO, create: ({ now }) => createDemoProvider({ now }) },
};

function registeredIds(registry: ProviderRegistry): string {
  return Object.keys(registry).join(", ");
}

/**
 * The registration for `id`.
 *
 * @throws Error naming `MARKET_DATA_PROVIDER` when `id` is not registered.
 */
export function getProviderRegistration(
  id: string = env.MARKET_DATA_PROVIDER,
  registry: ProviderRegistry = PROVIDER_REGISTRY,
): ProviderRegistration {
  const registration = Object.hasOwn(registry, id) ? registry[id] : undefined;
  if (!registration) {
    throw new Error(
      `MARKET_DATA_PROVIDER="${id}" is not a registered market-data provider (registered: ${registeredIds(registry)}).`,
    );
  }
  return registration;
}

/**
 * Instantiates the provider selected by `id` (default: `MARKET_DATA_PROVIDER`).
 *
 * @throws Error when the id is unknown or the provider's API key variable is not set.
 */
export function createProvider(
  id: string = env.MARKET_DATA_PROVIDER,
  options: { env?: Env; registry?: ProviderRegistry; now?: () => Date } = {},
): MarketDataProvider {
  const source = options.env ?? env;
  const registration = getProviderRegistration(id, options.registry ?? PROVIDER_REGISTRY);
  let apiKey: string | undefined;
  if (registration.apiKeyEnvVar) {
    const value = source[registration.apiKeyEnvVar] ?? marketDataApiKey(id, source);
    apiKey = typeof value === "string" && value.trim() !== "" ? value : undefined;
    if (!apiKey) {
      throw new Error(
        `MARKET_DATA_PROVIDER="${id}" requires ${registration.apiKeyEnvVar} to be set; refusing to fall back to demo data.`,
      );
    }
  }
  return registration.create({ apiKey, now: options.now });
}
