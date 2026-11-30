import "server-only";

/**
 * Server-side loaders of the builder: reference data for the wizard and company lookups for its
 * autocomplete. Market reads here carry no request-time marker, so callers run them only after a
 * request-time read (the session, or an `@/lib/indices` read).
 */

import { BENCHMARKS, benchmarkProxyNote } from "@/lib/domain/benchmarks";
import { countryName } from "@/lib/domain/countries";
import { EXCHANGES } from "@/lib/domain/exchanges";
import {
  getMarketData,
  getProviderInfo,
  getSecuritiesByIds,
  getSecurityBySymbol,
  getSecurityFacets,
  listSecurities,
  toSecurityRef,
  type SecurityListItem,
} from "@/lib/market";
import { getSearchSuggestions } from "@/lib/search";
import { todayISO } from "@/lib/utils/dates";

import type {
  BuilderCompany,
  BuilderReference,
  CompanyGroup,
  CompanySearchResponse,
} from "./types";

/** Results per page of a company search. */
export const COMPANY_PAGE_SIZE = 20;
const SUGGESTION_COUNT = 10;

function dataSource(): { name: string; isDemo: boolean } {
  const info = getProviderInfo();
  return { name: info.name, isDemo: info.isDemo };
}

async function marketCaps(items: readonly SecurityListItem[]): Promise<Map<string, number | null>> {
  const priced = items.filter((item) => item.isActive);
  if (priced.length === 0) return new Map();
  try {
    const quotes = await getMarketData().getQuotes(priced.map(toSecurityRef));
    return new Map([...quotes].map(([id, quote]) => [id, quote.marketCap]));
  } catch {
    // A missing quote only hides the market cap; the company can still be found and added.
    return new Map();
  }
}

function toBuilderCompany(item: SecurityListItem, marketCap: number | null): BuilderCompany {
  return {
    securityId: item.id,
    symbol: item.symbol,
    ticker: item.ticker,
    name: item.company.name,
    description: item.company.description,
    mic: item.mic,
    exchangeCode: item.exchange.code,
    exchangeName: item.exchange.name,
    sector: item.company.sector,
    industry: item.company.industry,
    country: item.company.country,
    countryName: countryName(item.company.country),
    currency: item.currency,
    foundedYear: item.company.foundedYear,
    listedSince: item.listedSince,
    type: item.type,
    isActive: item.isActive,
    marketCap,
  };
}

async function enrich(items: readonly SecurityListItem[]): Promise<BuilderCompany[]> {
  const caps = await marketCaps(items);
  return items.map((item) => toBuilderCompany(item, caps.get(item.id) ?? null));
}

/** Companies by security id, in the given order (unknown ids are skipped). */
export async function loadBuilderCompanies(ids: readonly string[]): Promise<BuilderCompany[]> {
  if (ids.length === 0) return [];
  return enrich(await getSecuritiesByIds([...ids]));
}

/**
 * The company named by a `TICKER.MIC` symbol from a link (`/create?add=`), or `null` when the
 * symbol is malformed or unknown. Whether it can be added is still up to the reducer.
 */
export async function loadBuilderCompanyBySymbol(symbol: string): Promise<BuilderCompany | null> {
  if (!/^[A-Za-z0-9.\-]{3,24}$/.test(symbol)) return null;
  const item = await getSecurityBySymbol(symbol);
  return item ? (await enrich([item]))[0] : null;
}

/** Everything the wizard needs besides the index itself. */
export async function loadBuilderReference(): Promise<BuilderReference> {
  const facets = await getSecurityFacets();
  return {
    today: todayISO(),
    benchmarks: BENCHMARKS.map((benchmark) => ({
      id: benchmark.id,
      name: benchmark.name,
      note: benchmarkProxyNote(benchmark),
    })),
    sectors: facets.sectors.map((facet) => ({ ...facet, label: facet.value })),
    countries: facets.countries
      .map((facet) => ({ ...facet, label: countryName(facet.value) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    exchanges: facets.exchanges.map((facet) => ({
      value: facet.value,
      label: `${facet.code} · ${facet.name}`,
      count: facet.count,
    })),
    dataSource: dataSource(),
  };
}

export interface CompanySearchParams {
  q: string;
  sector: string | null;
  country: string | null;
  mic: string | null;
  offset: number;
}

/** An exchange named by its code, MIC or full name ("NYSE", "XLON", "B3", "London Stock Exchange"). */
export function exchangeFromQuery(q: string): string | null {
  const wanted = q.trim().toLowerCase();
  if (wanted.length < 2) return null;
  const match = EXCHANGES.find(
    (exchange) =>
      exchange.code.toLowerCase() === wanted ||
      exchange.mic.toLowerCase() === wanted ||
      exchange.name.toLowerCase() === wanted,
  );
  return match?.mic ?? null;
}

/**
 * The builder's company search. With text it searches tickers, names and aliases (ETFs and
 * delisted securities are included so the list can explain why they cannot be added); an
 * exchange name lists that exchange. Without text and filters it returns suggestions.
 */
export async function searchCompanies(params: CompanySearchParams): Promise<CompanySearchResponse> {
  const source = dataSource();
  const q = params.q.trim();
  const filtered = Boolean(params.sector || params.country || params.mic);

  if (!q && !filtered) {
    const [suggested, largest] = await Promise.all([
      getSearchSuggestions(null, { scope: "companies", limit: SUGGESTION_COUNT }),
      listSecurities({ limit: SUGGESTION_COUNT }),
    ]);
    const popularItems = await getSecuritiesByIds(
      suggested.companies.map((company) => company.securityId),
    );
    const seen = new Set(popularItems.map((item) => item.id));
    const largestItems = largest.items.filter((item) => !seen.has(item.id));
    const [popular, biggest] = await Promise.all([enrich(popularItems), enrich(largestItems)]);
    const groups: CompanyGroup[] = [
      { id: "popular", title: "Popular in indices", items: popular },
      { id: "largest", title: "Large companies", items: biggest },
    ].filter((group) => group.items.length > 0);
    return {
      mode: "suggestions",
      groups,
      total: groups.reduce((sum, group) => sum + group.items.length, 0),
      nextOffset: null,
      dataSource: source,
    };
  }

  const exchangeMic = q ? exchangeFromQuery(q) : null;
  const text = exchangeMic ? "" : q;
  const result = await listSecurities({
    q: text || undefined,
    sector: params.sector ?? undefined,
    country: params.country ?? undefined,
    mic: exchangeMic ?? params.mic ?? undefined,
    type: text ? "all" : "common",
    includeInactive: Boolean(text),
    limit: COMPANY_PAGE_SIZE,
    offset: params.offset,
  });
  const items = await enrich(result.items);
  const next = result.offset + result.items.length;
  return {
    mode: "results",
    groups: [{ id: "results", title: "Results", items }],
    total: result.total,
    nextOffset: next < result.total ? next : null,
    dataSource: source,
  };
}
