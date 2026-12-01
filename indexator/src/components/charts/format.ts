/**
 * Axis and tooltip formatters for charts, built on `@/lib/utils/format` so figures read the same
 * as everywhere else (en-US, typographic minus, em dash for missing values).
 */

import type { PeriodKey } from "@/lib/engine/types";
import {
  formatCompactCount,
  formatDate,
  formatNumber,
  formatPercent,
  formatSignedPercent,
  MINUS_SIGN,
} from "@/lib/utils/format";

/** Decimals needed so neighbouring ticks `step` apart print differently (capped at `max`). */
export function decimalsForStep(step: number, max = 2): number {
  if (!(step > 0) || !Number.isFinite(step)) return 0;
  return Math.min(max, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)));
}

/**
 * Formatter for a value axis of index levels: full figures under 10,000 (`1,250`), compact above
 * (`12.5K`), with just enough decimals for the tick step.
 */
export function levelTickFormatter(ticks: readonly number[]): (value: number) => string {
  const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 1;
  const largest = Math.max(...ticks.map((tick) => Math.abs(tick)), 0);
  if (largest >= 10_000) return (value) => formatCompactCount(value);
  const decimals = decimalsForStep(step);
  return (value) => formatNumber(value, decimals);
}

/** Formatter for a value axis of returns (fractions): `+10%`, `0%`, `−2.5%`. */
export function percentTickFormatter(ticks: readonly number[]): (value: number) => string {
  const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 0.01;
  const decimals = decimalsForStep(step * 100, 1);
  return (value) =>
    Math.abs(value) < 1e-12 ? "0%" : formatSignedPercent(value, decimals).replace(/\.0+%$/, "%");
}

/** A weight or share for legends and labels: `12.50%`. */
export function formatShare(value: number, decimals = 2): string {
  return formatPercent(value, decimals);
}

/**
 * Rounds shares (fractions) to `decimals` percent decimals so that the rounded rows add up to the
 * rounded total, as a legend or table with a Total row must (largest-remainder method: every share
 * is rounded down, then the units still missing go to the largest remainders). 1/3 × 3 at one
 * decimal gives 33.4% + 33.3% + 33.3% = 100.0%, not 99.9%.
 */
export function roundSharesToTotal(values: readonly number[], decimals = 1): number[] {
  const scale = 10 ** (decimals + 2);
  const scaled = values.map((value) => (Number.isFinite(value) ? value * scale : 0));
  // A share like 0.335 is 33.499999… in binary; nudge before flooring so it counts as 33.5.
  const floors = scaled.map((value) => Math.floor(value + 1e-6));
  const target = Math.round(scaled.reduce((sum, value) => sum + value, 0));
  let missing = target - floors.reduce((sum, value) => sum + value, 0);
  const order = scaled
    .map((value, index) => ({ index, remainder: value - floors[index] }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of order) {
    if (missing <= 0) break;
    floors[index] += 1;
    missing -= 1;
  }
  return floors.map((value) => value / scale);
}

const timeFormats = new Map<string, Intl.DateTimeFormat>();

function timeFormat(timeZone: string): Intl.DateTimeFormat {
  let format = timeFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone,
    });
    timeFormats.set(timeZone, format);
  }
  return format;
}

const zoneFormats = new Map<string, Intl.DateTimeFormat>();

function zoneName(instant: Date, timeZone: string): string {
  let format = zoneFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" });
    zoneFormats.set(timeZone, format);
  }
  return format.formatToParts(instant).find((part) => part.type === "timeZoneName")?.value ?? "";
}

/** `14:05` in the given zone. */
export function formatClock(instant: Date, timeZone = "UTC"): string {
  return timeFormat(timeZone).format(instant);
}

/** `Nov 27, 14:05 EST`: the tooltip date of an intraday point. */
export function formatIntradayStamp(instant: Date, timeZone = "UTC"): string {
  return `${formatDate(instant, "short", timeZone)}, ${formatClock(instant, timeZone)} ${zoneName(instant, timeZone)}`.trim();
}

const MONTH_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

export type DateTickUnit = "time" | "day" | "month" | "year";

/** Which unit the x-axis labels of a window should use. */
export function dateTickUnit(spanDays: number, intraday: boolean): DateTickUnit {
  if (intraday || spanDays < 2) return "time";
  if (spanDays <= 100) return "day";
  if (spanDays <= 3 * 366) return "month";
  return "year";
}

/**
 * A date tick label: `14:00`, `Nov 3`, `Mar` (or `2026` on a January tick), `2024`.
 * Dates are calendar days at UTC midnight; times are rendered in `timeZone`.
 */
export function formatDateTick(instant: Date, unit: DateTickUnit, timeZone = "UTC"): string {
  switch (unit) {
    case "time":
      return formatClock(instant, timeZone);
    case "day":
      return formatDate(instant, "short");
    case "month":
      return instant.getUTCMonth() === 0
        ? String(instant.getUTCFullYear())
        : MONTH_FORMAT.format(instant);
    case "year":
      return String(instant.getUTCFullYear());
  }
}

/** Plain-English length of a period, for titles and summaries ("1 year", "year to date"). */
export const PERIOD_PHRASE: Record<PeriodKey, string> = {
  "1D": "1 day",
  "1W": "1 week",
  "1M": "1 month",
  "3M": "3 months",
  "6M": "6 months",
  YTD: "the year to date",
  "1Y": "1 year",
  "5Y": "5 years",
  ALL: "all available history",
};

/** "Up 12.4%" / "Down 3.1%" / "Unchanged": a return in words, for accessible names. */
export function describeChange(change: number | null, decimals = 1): string {
  if (change === null || !Number.isFinite(change)) return "No change data";
  const text = formatPercent(Math.abs(change), decimals);
  if (text === formatPercent(0, decimals)) return "Unchanged";
  return `${change > 0 ? "Up" : "Down"} ${text}`;
}

/** Rough rendered width of a label in the chart's 11px Geist, for collision checks. */
export function estimateTextWidth(text: string, fontSize = 11): number {
  let units = 0;
  for (const char of text) {
    if (char === " " || char === "," || char === "." || char === ":") units += 0.3;
    else if (char === MINUS_SIGN || char === "+" || char === "%") units += 0.62;
    else if (/[0-9]/.test(char)) units += 0.6;
    else if (/[A-Z]/.test(char)) units += 0.66;
    else units += 0.55;
  }
  return units * fontSize;
}
