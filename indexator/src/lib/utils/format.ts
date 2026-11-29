/**
 * Display formatters for figures, dates and counts.
 *
 * All of them are pure, use a fixed locale (`en-US`) and format dates in UTC unless told otherwise,
 * so the server render and the browser always produce the same text (no hydration mismatches).
 *
 * Conventions:
 * - returns, weights and percentages are passed as **fractions** (`0.1234` → `12.34%`);
 * - `null` / `undefined` / non-finite input renders as an em dash (`EMPTY_VALUE`), which is how the
 *   UI shows "not enough history" — never as a made-up zero;
 * - negative numbers use the typographic minus sign (`MINUS_SIGN`, U+2212), not a hyphen;
 * - a value that rounds to zero is shown without a sign.
 */

import type { ISODate } from "../engine/types";
import { isISODate, parseISODate } from "./dates";

const LOCALE = "en-US";

/** Placeholder for a figure that does not exist (too little history, no data). */
export const EMPTY_VALUE = "—";

/** U+2212. Reads as "minus" in screen readers and lines up with tabular figures. */
export const MINUS_SIGN = "−";

type MaybeNumber = number | null | undefined;

const numberFormats = new Map<string, Intl.NumberFormat>();

function numberFormat(options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = JSON.stringify(options);
  let format = numberFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(LOCALE, options);
    numberFormats.set(key, format);
  }
  return format;
}

const dateFormats = new Map<string, Intl.DateTimeFormat>();

function dateFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = JSON.stringify(options);
  let format = dateFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(LOCALE, options);
    dateFormats.set(key, format);
  }
  return format;
}

function isMissing(value: MaybeNumber): value is null | undefined {
  return value === null || value === undefined || !Number.isFinite(value);
}

/** Collapses anything that would print as zero at `decimals` places to a clean `0` (no "-0.00"). */
function snapToZero(value: number, decimals: number): number {
  return Math.abs(value) < 0.5 / 10 ** decimals ? 0 : value;
}

function typographic(text: string): string {
  return text.replace(/-/g, MINUS_SIGN);
}

function formatFixed(value: number, decimals: number, signed: boolean): string {
  return typographic(
    numberFormat({
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      signDisplay: signed ? "exceptZero" : "auto",
    }).format(snapToZero(value, decimals)),
  );
}

/** Plain number with thousands separators: `1234.5` → `1,234.50`. */
export function formatNumber(value: MaybeNumber, decimals: number = 2): string {
  if (isMissing(value)) return EMPTY_VALUE;
  return formatFixed(value, decimals, false);
}

/** Number with an explicit sign, e.g. an index point change: `12.3` → `+12.30`, `-4` → `−4.00`. */
export function formatSignedNumber(value: MaybeNumber, decimals: number = 2): string {
  if (isMissing(value)) return EMPTY_VALUE;
  return formatFixed(value, decimals, true);
}

/** Fraction as a percentage: `0.1234` → `12.34%`, `-0.05` → `−5.00%`. */
export function formatPercent(value: MaybeNumber, decimals: number = 2): string {
  if (isMissing(value)) return EMPTY_VALUE;
  return `${formatFixed(value * 100, decimals, false)}%`;
}

/** Fraction as a signed percentage, for returns and changes: `0.1234` → `+12.34%`, `0` → `0.00%`. */
export function formatSignedPercent(value: MaybeNumber, decimals: number = 2): string {
  if (isMissing(value)) return EMPTY_VALUE;
  return `${formatFixed(value * 100, decimals, true)}%`;
}

/** A constituent or exposure weight (fraction): `0.125` → `12.50%`. */
export function formatWeight(value: MaybeNumber, decimals: number = 2): string {
  return formatPercent(value, decimals);
}

export type Trend = "up" | "down" | "flat";

/**
 * Direction of a return (fraction) **as it will be displayed**: a value that prints as `0.00%` is
 * `flat`, so colour and arrow never disagree with the text next to them.
 */
export function trendOf(value: MaybeNumber, decimals: number = 2): Trend {
  if (isMissing(value)) return "flat";
  const shown = snapToZero(value * 100, decimals);
  return shown > 0 ? "up" : shown < 0 ? "down" : "flat";
}

/** An index level: `1234.567` → `1,234.57`. */
export function formatIndexLevel(value: MaybeNumber, decimals: number = 2): string {
  return formatNumber(value, decimals);
}

/**
 * Money in a given ISO 4217 currency: `$1,234.56`, `R$1,234.56`, `¥1,235`.
 * `decimals` defaults to the currency's own minor units (2 for USD, 0 for JPY/KRW).
 */
export function formatCurrency(value: MaybeNumber, currency: string, decimals?: number): string {
  if (isMissing(value)) return EMPTY_VALUE;
  const digits =
    decimals === undefined
      ? {}
      : { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
  try {
    return typographic(numberFormat({ style: "currency", currency, ...digits }).format(value));
  } catch {
    // Not a currency code Intl knows: keep the number honest and show the code as given.
    return `${formatNumber(value, decimals ?? 2)} ${currency}`;
  }
}

/** A share price. Sub-unit prices keep four decimals so penny stocks do not collapse to `0.00`. */
export function formatPrice(value: MaybeNumber, currency: string): string {
  if (isMissing(value)) return EMPTY_VALUE;
  const needsPrecision = value !== 0 && Math.abs(value) < 1;
  return formatCurrency(value, currency, needsPrecision ? 4 : undefined);
}

/** Large money amounts in compact form: `2810000000000` → `$2.81T`, `950300000` → `$950M`. */
export function formatCompactCurrency(value: MaybeNumber, currency: string): string {
  if (isMissing(value)) return EMPTY_VALUE;
  const options: Intl.NumberFormatOptions = {
    notation: "compact",
    compactDisplay: "short",
    maximumSignificantDigits: 3,
  };
  try {
    return typographic(numberFormat({ style: "currency", currency, ...options }).format(value));
  } catch {
    return `${typographic(numberFormat(options).format(value))} ${currency}`;
  }
}

/** Market capitalisation in its currency, compact: `$2.81T`. */
export function formatMarketCap(value: MaybeNumber, currency: string): string {
  return formatCompactCurrency(value, currency);
}

/** Whole number with separators: `12345` → `12,345`. */
export function formatCount(value: MaybeNumber): string {
  if (isMissing(value)) return EMPTY_VALUE;
  return formatFixed(Math.round(value), 0, false);
}

/** Compact count for followers, likes, views: `950` → `950`, `1234` → `1.2K`, `3400000` → `3.4M`. */
export function formatCompactCount(value: MaybeNumber): string {
  if (isMissing(value)) return EMPTY_VALUE;
  return typographic(
    numberFormat({
      notation: "compact",
      compactDisplay: "short",
      maximumFractionDigits: 1,
    }).format(Math.round(value)),
  );
}

/** `"1 company"` / `"12 companies"`: a count with the right noun form. */
export function pluralize(count: number, singular: string, plural: string = `${singular}s`): string {
  return `${formatCount(count)} ${count === 1 ? singular : plural}`;
}

export type DateStyle = "short" | "medium" | "long" | "monthYear" | "weekday";

const DATE_STYLES: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  /** `Nov 29` */
  short: { month: "short", day: "numeric" },
  /** `Nov 29, 2026` */
  medium: { month: "short", day: "numeric", year: "numeric" },
  /** `November 29, 2026` */
  long: { month: "long", day: "numeric", year: "numeric" },
  /** `Nov 2026` */
  monthYear: { month: "short", year: "numeric" },
  /** `Sun, Nov 29` */
  weekday: { weekday: "short", month: "short", day: "numeric" },
};

function toInstant(value: ISODate | Date | number): Date | null {
  if (typeof value === "string") return isISODate(value) ? parseISODate(value) : null;
  const instant = value instanceof Date ? value : new Date(value);
  return Number.isNaN(instant.getTime()) ? null : instant;
}

/**
 * A calendar date. ISO dates (`YYYY-MM-DD`) are rendered exactly as written; instants (`Date` or
 * epoch ms) are rendered in `timeZone` (UTC by default, so server and client agree).
 */
export function formatDate(
  value: ISODate | Date | number | null | undefined,
  style: DateStyle = "medium",
  timeZone: string = "UTC",
): string {
  if (value === null || value === undefined) return EMPTY_VALUE;
  const instant = toInstant(value);
  if (!instant) return EMPTY_VALUE;
  const zone = typeof value === "string" ? "UTC" : timeZone;
  return dateFormat({ ...DATE_STYLES[style], timeZone: zone }).format(instant);
}

/**
 * Date and time of an instant with its zone spelled out: `Nov 29, 2026, 14:05 UTC`.
 * 24-hour clock: unambiguous, and free of the AM/PM spacing that differs between ICU versions.
 */
export function formatDateTime(
  value: Date | number | null | undefined,
  timeZone: string = "UTC",
): string {
  if (value === null || value === undefined) return EMPTY_VALUE;
  const instant = toInstant(value);
  if (!instant) return EMPTY_VALUE;
  return dateFormat({
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
    timeZoneName: "short",
  }).format(instant);
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/**
 * How long ago something happened, social-feed style: `just now`, `5m ago`, `3h ago`, `2d ago`,
 * `3w ago`, then the date (`Nov 12, 2026`) once it is more than five weeks old.
 *
 * `now` defaults to the current time. In a server component that default reads the clock during
 * render, so call this after request-time data has been read (or pass `now` explicitly).
 */
export function formatRelativeTime(
  value: Date | number | null | undefined,
  now: Date | number = Date.now(),
): string {
  if (value === null || value === undefined) return EMPTY_VALUE;
  const instant = toInstant(value);
  if (!instant) return EMPTY_VALUE;
  const elapsed = (now instanceof Date ? now.getTime() : now) - instant.getTime();
  if (elapsed < MINUTE) return "just now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}m ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)}h ago`;
  if (elapsed < WEEK) return `${Math.floor(elapsed / DAY)}d ago`;
  if (elapsed < 5 * WEEK) return `${Math.floor(elapsed / WEEK)}w ago`;
  return formatDate(instant, "medium");
}
