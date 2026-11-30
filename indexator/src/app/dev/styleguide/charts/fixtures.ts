/**
 * Deterministic fixture data for the charts gallery. Synthetic random walks from a seeded PRNG —
 * illustrative shapes only, never real market data. Identical on the server and in the browser.
 */

import type {
  ContributionBarRow,
  IntradayPoint,
  PerformanceSeries,
  ShareDatum,
  WeightBarRow,
} from "@/components/charts";
import type { ISODate, ValuePoint } from "@/lib/engine/types";
import { addDays, isWeekday } from "@/lib/utils/dates";

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random: () => number): number {
  const u = Math.max(random(), 1e-12);
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** A business-day random walk from `start` to `end` (inclusive), starting at `base`. */
function walk(
  seed: number,
  start: ISODate,
  end: ISODate,
  { base = 1000, drift = 0.0004, vol = 0.012 } = {},
): ValuePoint[] {
  const random = mulberry32(seed);
  const points: ValuePoint[] = [];
  let value = base;
  for (let date = start; date <= end; date = addDays(date, 1)) {
    if (!isWeekday(date)) continue;
    if (points.length > 0) value *= Math.exp(drift - (vol * vol) / 2 + vol * gaussian(random));
    points.push({ date, value: Math.round(value * 100) / 100 });
  }
  return points;
}

/** Minute bars every 5 minutes for the half-day session of Nov 27, 2026 (09:30–13:00 New York). */
function intraday(seed: number, previousClose: number, close: number): IntradayPoint[] {
  const random = mulberry32(seed);
  const start = Date.parse("2026-11-27T14:30:00Z");
  const steps = 42;
  const points: IntradayPoint[] = [{ time: start, value: previousClose }];
  let value = previousClose;
  for (let i = 1; i <= steps; i += 1) {
    const pull = (close - value) / (steps - i + 1);
    value += pull + previousClose * 0.0011 * gaussian(random);
    points.push({ time: start + i * 5 * 60_000, value: i === steps ? close : value });
  }
  return points;
}

const END: ISODate = "2026-11-27";

const ai = walk(7, "2019-01-02", END, { drift: 0.0007, vol: 0.016 });
const benchmark = walk(11, "2019-01-02", END, { base: 1000, drift: 0.00045, vol: 0.011 });

export const AI_LIVE_FROM: ISODate = "2025-03-03";

export const aiSeries: PerformanceSeries = {
  id: "ai-revolution",
  label: "The AI Revolution",
  points: ai,
  intraday: intraday(3, ai[ai.length - 2].value, ai[ai.length - 1].value),
};

export const benchmarkSeries: PerformanceSeries = {
  id: "sp500",
  label: "S&P 500 (demo proxy)",
  color: "muted",
  points: benchmark,
  intraday: intraday(
    5,
    benchmark[benchmark.length - 2].value,
    benchmark[benchmark.length - 1].value,
  ),
};

export const compareSeries: PerformanceSeries[] = [
  aiSeries,
  {
    id: "women-at-the-helm",
    label: "Women at the Helm",
    points: walk(21, "2019-01-02", END, { drift: 0.0005, vol: 0.012 }),
  },
  {
    id: "global-energy",
    label: "Global Energy",
    points: walk(33, "2019-01-02", END, { drift: 0.0002, vol: 0.017 }),
  },
  {
    id: "space-economy",
    label: "Space Economy",
    points: walk(45, "2019-01-02", END, { drift: 0.0006, vol: 0.021 }),
  },
  {
    id: "old-economy",
    label: "The Old Economy",
    points: walk(58, "2019-01-02", END, { drift: 0.0001, vol: 0.008 }),
  },
];

/** A young index: five months of backtest, published in September. 1Y and 5Y have no data. */
export const youngSeries: PerformanceSeries = {
  id: "brazil-hidden-champions",
  label: "Brazil's Hidden Champions",
  points: walk(91, "2026-06-01", END, { drift: -0.0003, vol: 0.014 }),
};
export const YOUNG_LIVE_FROM: ISODate = "2026-09-14";

export const sparklines = {
  up: walk(17, "2025-11-27", END, { drift: 0.0011, vol: 0.012 }).map((point) => point.value),
  down: walk(13, "2025-11-27", END, { drift: -0.0012, vol: 0.013 }).map((point) => point.value),
  flat: Array.from({ length: 30 }, () => 1000),
  single: [1000],
  empty: [] as number[],
};

export const sectorShares: ShareDatum[] = [
  { key: "technology", label: "Technology", value: 0.4125 },
  { key: "communication-media", label: "Communication & Media", value: 0.1512 },
  { key: "consumer-discretionary", label: "Consumer Discretionary", value: 0.1104 },
  { key: "industrials", label: "Industrials", value: 0.0921 },
  { key: "healthcare", label: "Healthcare", value: 0.0688 },
  { key: "financials", label: "Financials", value: 0.0602 },
  { key: "energy", label: "Energy", value: 0.0411 },
  { key: "materials", label: "Materials", value: 0.0287 },
  { key: "utilities", label: "Utilities", value: 0.0198 },
  { key: "real-estate", label: "Real Estate", value: 0.0152 },
];

export const countryShares: ShareDatum[] = [
  { key: "US", label: "United States", value: 0.7 },
  { key: "TW", label: "Taiwan", value: 0.12 },
  { key: "NL", label: "Netherlands", value: 0.1 },
  { key: "KR", label: "South Korea", value: 0.08 },
];

export const companies = [
  { key: "nvda", label: "NVIDIA", sub: "NVDA", mic: "XNAS", value: 0.18, change: 0.0213 },
  { key: "msft", label: "Microsoft", sub: "MSFT", mic: "XNAS", value: 0.16, change: 0.0041 },
  {
    key: "tsm",
    label: "Taiwan Semiconductor Manufacturing",
    sub: "TSM",
    mic: "XNYS",
    value: 0.12,
    change: -0.0108,
  },
  { key: "googl", label: "Alphabet", sub: "GOOGL", mic: "XNAS", value: 0.11, change: 0.0077 },
  { key: "asml", label: "ASML Holding", sub: "ASML", mic: "XNAS", value: 0.1, change: -0.0032 },
  { key: "amzn", label: "Amazon", sub: "AMZN", mic: "XNAS", value: 0.09, change: 0 },
  { key: "meta", label: "Meta Platforms", sub: "META", mic: "XNAS", value: 0.08, change: 0.0154 },
  { key: "avgo", label: "Broadcom", sub: "AVGO", mic: "XNAS", value: 0.06, change: -0.0221 },
  {
    key: "amd",
    label: "Advanced Micro Devices",
    sub: "AMD",
    mic: "XNAS",
    value: 0.04,
    change: 0.0302,
  },
  {
    key: "pltr",
    label: "Palantir Technologies",
    sub: "PLTR",
    mic: "XNAS",
    value: 0.03,
    change: -0.0412,
  },
  { key: "snow", label: "Snowflake", sub: "SNOW", mic: "XNYS", value: 0.02, change: 0.0019 },
  { key: "path", label: "UiPath", sub: "PATH", mic: "XNYS", value: 0.01, change: -0.0005 },
];

export const companyShares: ShareDatum[] = companies.map(({ key, label, value }) => ({
  key,
  label,
  value,
}));

export const weightRows: Omit<WeightBarRow, "secondary">[] = companies.map(
  ({ key, label, sub, mic, value }) => ({ key, label, sub, value, href: `/stocks/${sub}.${mic}` }),
);

export const contributionRows: ContributionBarRow[] = [
  { key: "nvda", label: "NVIDIA", sub: "NVDA", value: 0.0231 },
  { key: "msft", label: "Microsoft", sub: "MSFT", value: 0.0094 },
  { key: "meta", label: "Meta Platforms", sub: "META", value: 0.0061 },
  { key: "googl", label: "Alphabet", sub: "GOOGL", value: 0.0032 },
  { key: "amzn", label: "Amazon", sub: "AMZN", value: 0.0004 },
  { key: "asml", label: "ASML Holding", sub: "ASML", value: -0.0018 },
  { key: "pltr", label: "Palantir Technologies", sub: "PLTR", value: -0.0049 },
  { key: "tsm", label: "Taiwan Semiconductor Manufacturing", sub: "TSM", value: -0.0087 },
];
