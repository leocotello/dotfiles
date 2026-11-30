/**
 * Fixtures for the engine's unit tests: tiny builders for hand-written price data and a seeded
 * random generator for property tests. Not part of the public API (not exported from `index.ts`).
 */

import { addDays, toDayNumber } from "./dates";
import type {
  CompositionSegment,
  ConstituentSeries,
  FxPoint,
  IndexSpec,
  ISODate,
  PricePoint,
} from "./types";

/** Deterministic PRNG (mulberry32): the same seed always yields the same sequence in [0, 1). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every Monday–Friday from `from` to `to`, inclusive. */
export function weekdays(from: ISODate, to: ISODate): ISODate[] {
  const dates: ISODate[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    // 1970-01-01 (day 0) was a Thursday.
    const weekday = (((toDayNumber(date) + 4) % 7) + 7) % 7;
    if (weekday !== 0 && weekday !== 6) dates.push(date);
  }
  return dates;
}

/**
 * Price bars from parallel arrays. A `null` close means "no bar that day" (market closed / not
 * listed yet). `adjCloses` defaults to the closes (no dividends).
 */
export function bars(
  dates: readonly ISODate[],
  closes: readonly (number | null)[],
  adjCloses?: readonly (number | null)[],
): PricePoint[] {
  const points: PricePoint[] = [];
  dates.forEach((date, index) => {
    const close = closes[index];
    if (close === null || close === undefined) return;
    points.push({ date, close, adjClose: adjCloses?.[index] ?? close });
  });
  return points;
}

/** FX points from parallel arrays; a `null` rate means "no rate published that day". */
export function fxSeries(dates: readonly ISODate[], rates: readonly (number | null)[]): FxPoint[] {
  const points: FxPoint[] = [];
  dates.forEach((date, index) => {
    const rate = rates[index];
    if (rate !== null && rate !== undefined) points.push({ date, rate });
  });
  return points;
}

/** A constituent in USD unless `extra.currency` says otherwise. */
export function constituent(
  id: string,
  prices: PricePoint[],
  extra: Partial<Omit<ConstituentSeries, "id" | "prices">> = {},
): ConstituentSeries {
  return { id, currency: "USD", prices, ...extra };
}

/** A one-segment-or-more spec with the conventional defaults (base 1,000, USD). */
export function indexSpec(
  startDate: ISODate,
  segments: CompositionSegment[],
  overrides: Partial<IndexSpec> = {},
): IndexSpec {
  return { baseValue: 1000, currency: "USD", startDate, segments, ...overrides };
}

/** A geometric random walk of `length` positive prices starting at `start`. */
export function randomWalk(
  random: () => number,
  length: number,
  start: number,
  dailyVolatility = 0.02,
): number[] {
  const prices: number[] = [];
  let price = start;
  for (let i = 0; i < length; i += 1) {
    if (i > 0) price *= Math.exp((random() - 0.48) * 2 * dailyVolatility);
    prices.push(price);
  }
  return prices;
}

/** Recursively freezes test inputs so a function that mutates them fails loudly. */
export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
}
