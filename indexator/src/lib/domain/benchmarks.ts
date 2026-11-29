import type { Mic } from "./exchanges";

export interface BenchmarkDefinition {
  /** Primary key of the `benchmarks` table and the value of `indices.benchmarkId`. */
  id: string;
  /** Name of the market index, used descriptively only. */
  name: string;
  shortName: string;
  /** Ticker and venue of the ETF whose prices stand in for the index. */
  proxyTicker: string;
  proxyMic: Mic;
}

/**
 * Market benchmarks an index can be compared with, in display order.
 *
 * Indexator does not license index data: each benchmark is tracked through an exchange-traded
 * fund that follows it. The UI must always say so (see `benchmarkProxyNote`). Full reference data
 * for the proxies lives in `src/data/seed/benchmarks.json`.
 */
export const BENCHMARKS = [
  { id: "sp500", name: "S&P 500", shortName: "S&P 500", proxyTicker: "SPY", proxyMic: "ARCX" },
  {
    id: "nasdaq100",
    name: "Nasdaq-100",
    shortName: "Nasdaq-100",
    proxyTicker: "QQQ",
    proxyMic: "XNAS",
  },
  {
    id: "dow30",
    name: "Dow Jones Industrial Average",
    shortName: "Dow 30",
    proxyTicker: "DIA",
    proxyMic: "ARCX",
  },
  {
    id: "russell2000",
    name: "Russell 2000",
    shortName: "Russell 2000",
    proxyTicker: "IWM",
    proxyMic: "ARCX",
  },
  {
    id: "world",
    name: "MSCI World",
    shortName: "MSCI World",
    proxyTicker: "URTH",
    proxyMic: "ARCX",
  },
  { id: "acwi", name: "MSCI ACWI", shortName: "MSCI ACWI", proxyTicker: "ACWI", proxyMic: "XNAS" },
  {
    id: "europe",
    name: "FTSE Developed Europe",
    shortName: "Europe",
    proxyTicker: "VGK",
    proxyMic: "ARCX",
  },
  { id: "ftse100", name: "FTSE 100", shortName: "FTSE 100", proxyTicker: "ISF", proxyMic: "XLON" },
  {
    id: "ibovespa",
    name: "Ibovespa",
    shortName: "Ibovespa",
    proxyTicker: "BOVA11",
    proxyMic: "BVMF",
  },
  {
    id: "emerging",
    name: "MSCI Emerging Markets",
    shortName: "Emerging Mkts",
    proxyTicker: "EEM",
    proxyMic: "ARCX",
  },
  { id: "japan", name: "MSCI Japan", shortName: "Japan", proxyTicker: "EWJ", proxyMic: "ARCX" },
] as const satisfies readonly BenchmarkDefinition[];

export type BenchmarkId = (typeof BENCHMARKS)[number]["id"];

export const BENCHMARK_IDS = BENCHMARKS.map((benchmark) => benchmark.id) as [
  BenchmarkId,
  ...BenchmarkId[],
];

/** Benchmark preselected in the builder. */
export const DEFAULT_BENCHMARK_ID: BenchmarkId = "sp500";

/** Benchmarks shown in the home page's market overview, in order. */
export const MARKET_OVERVIEW_BENCHMARK_IDS: readonly BenchmarkId[] = [
  "sp500",
  "nasdaq100",
  "dow30",
  "world",
  "europe",
  "ibovespa",
  "emerging",
  "japan",
];

export function isBenchmarkId(value: unknown): value is BenchmarkId {
  return typeof value === "string" && (BENCHMARK_IDS as readonly string[]).includes(value);
}

export function getBenchmark(id: string | null | undefined): BenchmarkDefinition | undefined {
  return BENCHMARKS.find((benchmark) => benchmark.id === id);
}

/**
 * The disclosure that must accompany a benchmark wherever it is shown:
 * `tracked via SPY (ETF proxy)`.
 */
export function benchmarkProxyNote(benchmark: Pick<BenchmarkDefinition, "proxyTicker">): string {
  return `tracked via ${benchmark.proxyTicker} (ETF proxy)`;
}
