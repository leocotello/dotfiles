/**
 * Calendar-date helpers for market dates (`ISODate` = `YYYY-MM-DD`).
 *
 * A market date has no time and no timezone, so everything here works on the calendar in UTC and
 * never touches the local timezone of the server or the browser. Pure; safe on client and server.
 */

import type { ISODate, PeriodKey, RebalanceFrequency } from "../engine/types";

export type { ISODate } from "../engine/types";

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

interface DateParts {
  year: number;
  /** 1–12 */
  month: number;
  day: number;
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0");
}

/** `Date.UTC` maps years 0–99 to 1900–1999; `setUTCFullYear` does not. */
function utcMs(year: number, month: number, day: number): number {
  return new Date(0).setUTCFullYear(year, month - 1, day);
}

function daysInMonth(year: number, month: number): number {
  return new Date(utcMs(year, month + 1, 0)).getUTCDate();
}

function readParts(value: string): DateParts | null {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

function partsOf(date: ISODate): DateParts {
  const parts = readParts(date);
  if (!parts) throw new RangeError(`Invalid ISO date: "${date}"`);
  return parts;
}

function toEpochDay(date: ISODate): number {
  const { year, month, day } = partsOf(date);
  return Math.round(utcMs(year, month, day) / MS_PER_DAY);
}

function fromEpochDay(epochDay: number): ISODate {
  return toISODate(new Date(epochDay * MS_PER_DAY));
}

/** `true` for a well-formed `YYYY-MM-DD` string that is a real calendar date (rejects `2025-02-30`). */
export function isISODate(value: unknown): value is ISODate {
  return typeof value === "string" && readParts(value) !== null;
}

/** Builds an ISO date from calendar parts (`month` is 1–12). Throws on an impossible date. */
export function isoDate(year: number, month: number, day: number): ISODate {
  const value = `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
  partsOf(value);
  return value;
}

/** The instant at 00:00 UTC of the given calendar date. Throws `RangeError` on an invalid date. */
export function parseISODate(date: ISODate): Date {
  const { year, month, day } = partsOf(date);
  return new Date(utcMs(year, month, day));
}

/** The UTC calendar date of an instant. */
export function toISODate(instant: Date): ISODate {
  return `${pad(instant.getUTCFullYear(), 4)}-${pad(instant.getUTCMonth() + 1, 2)}-${pad(instant.getUTCDate(), 2)}`;
}

/** Today's calendar date in UTC. */
export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now);
}

/** The calendar date an instant falls on in an IANA timezone (e.g. an exchange's `America/New_York`). */
export function isoDateInTimeZone(instant: Date, timeZone: string): ISODate {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return isoDate(read("year"), read("month"), read("day"));
}

/** Negative when `a` is earlier than `b`, positive when later, 0 when equal. */
export function compareISODates(a: ISODate, b: ISODate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function minISODate(first: ISODate, ...rest: ISODate[]): ISODate {
  return rest.reduce((min, date) => (date < min ? date : min), first);
}

export function maxISODate(first: ISODate, ...rest: ISODate[]): ISODate {
  return rest.reduce((max, date) => (date > max ? date : max), first);
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromEpochDay(toEpochDay(date) + days);
}

/** Moves by whole months, clamping the day to the target month's length (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(date: ISODate, months: number): ISODate {
  const { year, month, day } = partsOf(date);
  const index = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = (index % 12) + 1;
  return isoDate(targetYear, targetMonth, Math.min(day, daysInMonth(targetYear, targetMonth)));
}

/** Moves by whole years (Feb 29 lands on Feb 28 in a non-leap year). */
export function addYears(date: ISODate, years: number): ISODate {
  return addMonths(date, years * 12);
}

/** Calendar days from `from` to `to` (positive when `to` is later). */
export function diffInDays(from: ISODate, to: ISODate): number {
  return toEpochDay(to) - toEpochDay(from);
}

/** 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(date: ISODate): number {
  return parseISODate(date).getUTCDay();
}

export function isWeekend(date: ISODate): boolean {
  const day = dayOfWeek(date);
  return day === 0 || day === 6;
}

/** Monday–Friday. Exchange holidays are not known here; a weekday is a *potential* trading day. */
export function isWeekday(date: ISODate): boolean {
  return !isWeekend(date);
}

/** The date itself when it is a weekday, otherwise the Friday before. */
export function lastBusinessDayOnOrBefore(date: ISODate): ISODate {
  const day = dayOfWeek(date);
  if (day === 6) return addDays(date, -1);
  if (day === 0) return addDays(date, -2);
  return date;
}

/** The date itself when it is a weekday, otherwise the Monday after. */
export function firstBusinessDayOnOrAfter(date: ISODate): ISODate {
  const day = dayOfWeek(date);
  if (day === 6) return addDays(date, 2);
  if (day === 0) return addDays(date, 1);
  return date;
}

/** The closest weekday strictly before the date. */
export function previousBusinessDay(date: ISODate): ISODate {
  return lastBusinessDayOnOrBefore(addDays(date, -1));
}

/** The closest weekday strictly after the date. */
export function nextBusinessDay(date: ISODate): ISODate {
  return firstBusinessDayOnOrAfter(addDays(date, 1));
}

/** Every weekday from `from` to `to`, both inclusive, ascending. Empty when `from > to`. */
export function businessDaysBetween(from: ISODate, to: ISODate): ISODate[] {
  const days: ISODate[] = [];
  const end = toEpochDay(to);
  for (let epochDay = toEpochDay(from); epochDay <= end; epochDay += 1) {
    // 1970-01-01 (epoch day 0) was a Thursday.
    const weekday = (((epochDay + 4) % 7) + 7) % 7;
    if (weekday !== 0 && weekday !== 6) days.push(fromEpochDay(epochDay));
  }
  return days;
}

export function startOfMonth(date: ISODate): ISODate {
  const { year, month } = partsOf(date);
  return isoDate(year, month, 1);
}

export function endOfMonth(date: ISODate): ISODate {
  const { year, month } = partsOf(date);
  return isoDate(year, month, daysInMonth(year, month));
}

export function startOfQuarter(date: ISODate): ISODate {
  const { year, month } = partsOf(date);
  return isoDate(year, month - ((month - 1) % 3), 1);
}

export function endOfQuarter(date: ISODate): ISODate {
  return endOfMonth(addMonths(startOfQuarter(date), 2));
}

/** Half-years are January–June and July–December. */
export function startOfHalf(date: ISODate): ISODate {
  const { year, month } = partsOf(date);
  return isoDate(year, month <= 6 ? 1 : 7, 1);
}

export function endOfHalf(date: ISODate): ISODate {
  const { year, month } = partsOf(date);
  return month <= 6 ? isoDate(year, 6, 30) : isoDate(year, 12, 31);
}

export function startOfYear(date: ISODate): ISODate {
  return isoDate(partsOf(date).year, 1, 1);
}

export function endOfYear(date: ISODate): ISODate {
  return isoDate(partsOf(date).year, 12, 31);
}

/**
 * The look-back date of a performance period ending on `asOf`. A period return compares the value
 * on `asOf` with the **last value on or before** the returned date.
 *
 * - `1D` → the previous calendar day, `1W` → 7 days back
 * - `1M` / `3M` / `6M` / `1Y` / `5Y` → the same day that many months/years back (clamped to month end)
 * - `YTD` → 31 December of the previous year
 * - `ALL` → `null` (the series' own first date)
 */
export function lookbackDate(period: PeriodKey, asOf: ISODate): ISODate | null {
  switch (period) {
    case "1D":
      return addDays(asOf, -1);
    case "1W":
      return addDays(asOf, -7);
    case "1M":
      return addMonths(asOf, -1);
    case "3M":
      return addMonths(asOf, -3);
    case "6M":
      return addMonths(asOf, -6);
    case "YTD":
      return isoDate(partsOf(asOf).year - 1, 12, 31);
    case "1Y":
      return addYears(asOf, -1);
    case "5Y":
      return addYears(asOf, -5);
    case "ALL":
      return null;
  }
}

/** A rebalance frequency that has period boundaries (everything except `none`). */
export type PeriodicFrequency = Exclude<RebalanceFrequency, "none">;

/**
 * A sortable identifier of the calendar period a date belongs to: `2026-11` (monthly),
 * `2026-Q4` (quarterly), `2026-H2` (semiannual) or `2026` (annual).
 */
export function periodId(date: ISODate, frequency: PeriodicFrequency): string {
  const { year, month } = partsOf(date);
  switch (frequency) {
    case "monthly":
      return `${pad(year, 4)}-${pad(month, 2)}`;
    case "quarterly":
      return `${pad(year, 4)}-Q${Math.ceil(month / 3)}`;
    case "semiannual":
      return `${pad(year, 4)}-H${month <= 6 ? 1 : 2}`;
    case "annual":
      return pad(year, 4);
  }
}

export function isSamePeriod(a: ISODate, b: ISODate, frequency: PeriodicFrequency): boolean {
  return periodId(a, frequency) === periodId(b, frequency);
}

/** Last calendar day of the month / quarter / half-year / year the date belongs to. */
export function endOfPeriod(date: ISODate, frequency: PeriodicFrequency): ISODate {
  switch (frequency) {
    case "monthly":
      return endOfMonth(date);
    case "quarterly":
      return endOfQuarter(date);
    case "semiannual":
      return endOfHalf(date);
    case "annual":
      return endOfYear(date);
  }
}

/**
 * Period-end detection against a real trading calendar: `date` is the last trading day of its
 * period when the next trading date falls in a later period. With `nextTradingDate = null` (the
 * most recent date, its successor unknown) the answer is `false`: a period is only closed once a
 * later trading day proves it.
 */
export function isPeriodEnd(
  date: ISODate,
  nextTradingDate: ISODate | null,
  frequency: PeriodicFrequency,
): boolean {
  if (nextTradingDate === null) return false;
  return !isSamePeriod(date, nextTradingDate, frequency);
}

/**
 * Calendar-only period-end detection: `true` when `date` is a weekday and no later weekday exists
 * in the same period. Ignores exchange holidays; prefer `isPeriodEnd` when trading dates are known.
 */
export function isLastBusinessDayOfPeriod(date: ISODate, frequency: PeriodicFrequency): boolean {
  return isWeekday(date) && lastBusinessDayOnOrBefore(endOfPeriod(date, frequency)) === date;
}
