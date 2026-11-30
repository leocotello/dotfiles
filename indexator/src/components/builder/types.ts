/**
 * Data shapes shared by the builder's server loaders, its autocomplete route and its client
 * components. Types only, so both sides may import them.
 */

import type { ISODate } from "@/lib/engine/types";

/** A listed security as the builder shows it: reference facts plus the latest market cap. */
export interface BuilderCompany {
  securityId: string;
  /** Canonical `TICKER.MIC`; the company page lives at `/stocks/<symbol>`. */
  symbol: string;
  ticker: string;
  name: string;
  description: string;
  mic: string;
  exchangeCode: string;
  exchangeName: string;
  sector: string;
  industry: string;
  /** ISO-2 headquarters country. */
  country: string;
  countryName: string;
  /** Trading currency; `marketCap` is expressed in it. */
  currency: string;
  foundedYear: number | null;
  listedSince: ISODate | null;
  type: "common" | "etf";
  isActive: boolean;
  /** `null` when the provider has no price or share count. */
  marketCap: number | null;
}

export interface BuilderBenchmark {
  id: string;
  name: string;
  /** "Tracked via SPY (ETF proxy)" — shown wherever the benchmark is offered. */
  note: string;
}

export interface BuilderFacet {
  value: string;
  label: string;
  count: number;
}

/** Reference data the wizard needs, read once per page render on the server. */
export interface BuilderReference {
  /** The server's date (UTC) when the page was rendered. */
  today: ISODate;
  benchmarks: BuilderBenchmark[];
  sectors: BuilderFacet[];
  countries: BuilderFacet[];
  /** `value` is the exchange's MIC. */
  exchanges: BuilderFacet[];
  dataSource: { name: string; isDemo: boolean };
}

export interface CompanyGroup {
  id: string;
  title: string;
  items: BuilderCompany[];
}

/** `GET /api/securities` — search results, or suggestion groups when nothing was asked for. */
export interface CompanySearchResponse {
  mode: "results" | "suggestions";
  groups: CompanyGroup[];
  /** Matches before paging (results mode); the number of suggestions otherwise. */
  total: number;
  /** Offset of the next page, or `null` when everything is shown. */
  nextOffset: number | null;
  dataSource: { name: string; isDemo: boolean };
}
