/**
 * Calendar arithmetic on `ISODate` strings for the engine.
 *
 * The engine imports nothing from outside its own directory, so the handful of date helpers it
 * needs live here. Everything is integer maths on the proleptic Gregorian calendar: no `Date`
 * object, no timezone, no clock.
 */

import type { ISODate, PeriodKey, RebalanceFrequency } from "./types";

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0");
}

function yearOf(date: ISODate): number {
  return Number(date.slice(0, 4));
}

function monthOf(date: ISODate): number {
  return Number(date.slice(5, 7));
}

function dayOf(date: ISODate): number {
  return Number(date.slice(8, 10));
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

function toISO(year: number, month: number, day: number): ISODate {
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

/** `true` for a well-formed `YYYY-MM-DD` string that is a real calendar date. */
export function isValidISODate(value: unknown): value is ISODate {
  if (typeof value !== "string" || !ISO_DATE_PATTERN.test(value)) return false;
  const year = yearOf(value);
  const month = monthOf(value);
  const day = dayOf(value);
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

/** Days since 1970-01-01. */
export function toDayNumber(date: ISODate): number {
  const month = monthOf(date);
  const year = yearOf(date) - (month <= 2 ? 1 : 0);
  const era = Math.floor(year / 400);
  const yearOfEra = year - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + dayOf(date) - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

/** Inverse of `toDayNumber`. */
export function fromDayNumber(dayNumber: number): ISODate {
  const shifted = dayNumber + 719468;
  const era = Math.floor(shifted / 146097);
  const dayOfEra = shifted - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36524) -
      Math.floor(dayOfEra / 146096)) /
      365,
  );
  const dayOfYear =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const shiftedMonth = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * shiftedMonth + 2) / 5) + 1;
  const month = shiftedMonth < 10 ? shiftedMonth + 3 : shiftedMonth - 9;
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
  return toISO(year, month, day);
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromDayNumber(toDayNumber(date) + days);
}

/** Moves by whole months, clamping the day to the target month's length (Mar 31 − 1 month = Feb 28/29). */
export function addMonths(date: ISODate, months: number): ISODate {
  const index = yearOf(date) * 12 + (monthOf(date) - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return toISO(year, month, Math.min(dayOf(date), daysInMonth(year, month)));
}

/** Moves by whole years (Feb 29 lands on Feb 28 in a non-leap year). */
export function addYears(date: ISODate, years: number): ISODate {
  return addMonths(date, years * 12);
}

/** Calendar days from `from` to `to` (positive when `to` is later). */
export function diffInDays(from: ISODate, to: ISODate): number {
  return toDayNumber(to) - toDayNumber(from);
}

/**
 * Years between two dates as whole anniversaries plus the elapsed share of the following year, so
 * that an exact anniversary is exactly a whole number (2023-01-15 → 2025-01-15 = 2).
 */
export function yearFraction(from: ISODate, to: ISODate): number {
  if (to <= from) return 0;
  let whole = yearOf(to) - yearOf(from);
  if (addYears(from, whole) > to) whole -= 1;
  const anniversary = addYears(from, whole);
  const nextAnniversary = addYears(from, whole + 1);
  return whole + diffInDays(anniversary, to) / diffInDays(anniversary, nextAnniversary);
}

/**
 * The look-back date of a performance period ending on `asOf`; `null` for `ALL` (the series' own
 * first date). A period return compares the value on `asOf` with the last value on or before it.
 *
 * `1D` → previous calendar day, `1W` → 7 days back, `1M`/`3M`/`6M`/`1Y`/`5Y` → the same day that
 * many months or years back (clamped to the month end), `YTD` → 31 December of the previous year.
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
      return toISO(yearOf(asOf) - 1, 12, 31);
    case "1Y":
      return addYears(asOf, -1);
    case "5Y":
      return addYears(asOf, -5);
    case "ALL":
      return null;
  }
}

/**
 * A number identifying the rebalancing period a date belongs to; consecutive periods have
 * consecutive numbers. Two dates are in the same month / quarter / half-year / year exactly when
 * their indices are equal.
 */
export function periodIndex(date: ISODate, frequency: Exclude<RebalanceFrequency, "none">): number {
  const year = yearOf(date);
  const month = monthOf(date);
  switch (frequency) {
    case "monthly":
      return year * 12 + (month - 1);
    case "quarterly":
      return year * 4 + Math.floor((month - 1) / 3);
    case "semiannual":
      return year * 2 + (month > 6 ? 1 : 0);
    case "annual":
      return year;
  }
}

/** `2024-03-28` → `28 March 2024`, for generated methodology text. */
export function formatLongDate(date: ISODate): string {
  return `${dayOf(date)} ${MONTH_NAMES[monthOf(date) - 1]} ${yearOf(date)}`;
}
