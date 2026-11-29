import { describe, expect, it } from "vitest";

import {
  addDays,
  addMonths,
  addYears,
  businessDaysBetween,
  compareISODates,
  dayOfWeek,
  diffInDays,
  endOfHalf,
  endOfMonth,
  endOfPeriod,
  endOfQuarter,
  endOfYear,
  firstBusinessDayOnOrAfter,
  isISODate,
  isLastBusinessDayOfPeriod,
  isPeriodEnd,
  isSamePeriod,
  isWeekday,
  isWeekend,
  isoDate,
  isoDateInTimeZone,
  lastBusinessDayOnOrBefore,
  lookbackDate,
  maxISODate,
  minISODate,
  nextBusinessDay,
  parseISODate,
  periodId,
  previousBusinessDay,
  startOfHalf,
  startOfMonth,
  startOfQuarter,
  startOfYear,
  toISODate,
  todayISO,
} from "./dates";

describe("isISODate", () => {
  it("accepts real calendar dates", () => {
    expect(isISODate("2026-11-29")).toBe(true);
    expect(isISODate("2024-02-29")).toBe(true);
    expect(isISODate("2000-02-29")).toBe(true);
  });

  it("rejects impossible dates and other shapes", () => {
    expect(isISODate("2025-02-29")).toBe(false);
    expect(isISODate("1900-02-29")).toBe(false);
    expect(isISODate("2026-13-01")).toBe(false);
    expect(isISODate("2026-00-10")).toBe(false);
    expect(isISODate("2026-04-31")).toBe(false);
    expect(isISODate("2026-1-5")).toBe(false);
    expect(isISODate("2026-11-29T00:00:00Z")).toBe(false);
    expect(isISODate("")).toBe(false);
    expect(isISODate(20261129)).toBe(false);
    expect(isISODate(null)).toBe(false);
  });
});

describe("parse / format round trip", () => {
  it("parses to UTC midnight and formats back", () => {
    const parsed = parseISODate("2026-03-08");
    expect(parsed.toISOString()).toBe("2026-03-08T00:00:00.000Z");
    expect(toISODate(parsed)).toBe("2026-03-08");
  });

  it("formats an instant by its UTC calendar date, whatever the local timezone", () => {
    expect(toISODate(new Date("2026-01-01T23:59:59.999Z"))).toBe("2026-01-01");
    expect(toISODate(new Date("2026-01-01T00:00:00.000+14:00"))).toBe("2025-12-31");
    expect(todayISO(new Date("2026-11-29T12:00:00Z"))).toBe("2026-11-29");
  });

  it("throws on invalid input instead of producing a wrong date", () => {
    expect(() => parseISODate("2026-02-30")).toThrow(RangeError);
    expect(() => addDays("not-a-date", 1)).toThrow(RangeError);
    expect(() => isoDate(2026, 2, 30)).toThrow(RangeError);
  });

  it("handles years below 100 without the Date.UTC century quirk", () => {
    expect(toISODate(parseISODate("0050-03-01"))).toBe("0050-03-01");
    expect(addDays("0099-12-31", 1)).toBe("0100-01-01");
  });

  it("resolves the calendar date in a timezone", () => {
    const instant = new Date("2026-11-30T02:30:00Z");
    expect(isoDateInTimeZone(instant, "America/New_York")).toBe("2026-11-29");
    expect(isoDateInTimeZone(instant, "Asia/Tokyo")).toBe("2026-11-30");
    expect(isoDateInTimeZone(instant, "UTC")).toBe("2026-11-30");
  });
});

describe("arithmetic", () => {
  it("adds days across month, year and leap-day boundaries", () => {
    expect(addDays("2026-11-29", 1)).toBe("2026-11-30");
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2026-06-15", 0)).toBe("2026-06-15");
  });

  it("is not affected by daylight-saving changes", () => {
    // US DST starts 2026-03-08 and ends 2026-11-01; EU DST starts 2026-03-29.
    expect(addDays("2026-03-07", 1)).toBe("2026-03-08");
    expect(addDays("2026-03-08", 1)).toBe("2026-03-09");
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
    expect(addDays("2026-10-31", 2)).toBe("2026-11-02");
    expect(diffInDays("2026-03-01", "2026-04-01")).toBe(31);
  });

  it("adds months with end-of-month clamping", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2026-11-29", -1)).toBe("2026-10-29");
    expect(addMonths("2026-11-29", 2)).toBe("2027-01-29");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
    expect(addMonths("2026-05-31", -3)).toBe("2026-02-28");
    expect(addMonths("2026-08-31", 6)).toBe("2027-02-28");
  });

  it("adds years, moving Feb 29 to Feb 28 in non-leap years", () => {
    expect(addYears("2024-02-29", 1)).toBe("2025-02-28");
    expect(addYears("2024-02-29", 4)).toBe("2028-02-29");
    expect(addYears("2026-11-29", -5)).toBe("2021-11-29");
  });

  it("measures differences in calendar days", () => {
    expect(diffInDays("2026-01-01", "2026-01-01")).toBe(0);
    expect(diffInDays("2026-01-01", "2026-12-31")).toBe(364);
    expect(diffInDays("2024-01-01", "2024-12-31")).toBe(365);
    expect(diffInDays("2026-11-29", "2026-11-22")).toBe(-7);
  });

  it("compares and picks extremes", () => {
    expect(compareISODates("2026-01-01", "2026-01-02")).toBeLessThan(0);
    expect(compareISODates("2026-01-02", "2026-01-01")).toBeGreaterThan(0);
    expect(compareISODates("2026-01-01", "2026-01-01")).toBe(0);
    expect(minISODate("2026-03-01", "2025-12-31", "2026-01-15")).toBe("2025-12-31");
    expect(maxISODate("2026-03-01", "2025-12-31", "2026-01-15")).toBe("2026-03-01");
    expect(minISODate("2026-03-01")).toBe("2026-03-01");
  });
});

describe("weekdays and business days", () => {
  // 2026-11-27 is a Friday, 28 a Saturday, 29 a Sunday, 30 a Monday.
  it("knows the day of the week", () => {
    expect(dayOfWeek("2026-11-27")).toBe(5);
    expect(dayOfWeek("2026-11-28")).toBe(6);
    expect(dayOfWeek("2026-11-29")).toBe(0);
    expect(dayOfWeek("2026-11-30")).toBe(1);
    expect(dayOfWeek("1970-01-01")).toBe(4);
  });

  it("classifies weekends", () => {
    expect(isWeekend("2026-11-28")).toBe(true);
    expect(isWeekend("2026-11-29")).toBe(true);
    expect(isWeekday("2026-11-27")).toBe(true);
    expect(isWeekday("2026-11-30")).toBe(true);
    expect(isWeekday("2026-11-29")).toBe(false);
  });

  it("finds the last business day on or before a date", () => {
    expect(lastBusinessDayOnOrBefore("2026-11-27")).toBe("2026-11-27");
    expect(lastBusinessDayOnOrBefore("2026-11-28")).toBe("2026-11-27");
    expect(lastBusinessDayOnOrBefore("2026-11-29")).toBe("2026-11-27");
    expect(lastBusinessDayOnOrBefore("2026-11-30")).toBe("2026-11-30");
    // Sunday 1 March 2026 falls back into February.
    expect(lastBusinessDayOnOrBefore("2026-03-01")).toBe("2026-02-27");
  });

  it("finds the first business day on or after a date", () => {
    expect(firstBusinessDayOnOrAfter("2026-11-28")).toBe("2026-11-30");
    expect(firstBusinessDayOnOrAfter("2026-11-29")).toBe("2026-11-30");
    expect(firstBusinessDayOnOrAfter("2026-11-30")).toBe("2026-11-30");
  });

  it("steps strictly to the previous / next business day", () => {
    expect(previousBusinessDay("2026-11-30")).toBe("2026-11-27");
    expect(previousBusinessDay("2026-11-29")).toBe("2026-11-27");
    expect(previousBusinessDay("2026-11-27")).toBe("2026-11-26");
    expect(nextBusinessDay("2026-11-27")).toBe("2026-11-30");
    expect(nextBusinessDay("2026-11-28")).toBe("2026-11-30");
    expect(nextBusinessDay("2026-11-30")).toBe("2026-12-01");
  });

  it("lists business days in a range", () => {
    expect(businessDaysBetween("2026-11-26", "2026-12-01")).toEqual([
      "2026-11-26",
      "2026-11-27",
      "2026-11-30",
      "2026-12-01",
    ]);
    expect(businessDaysBetween("2026-11-28", "2026-11-29")).toEqual([]);
    expect(businessDaysBetween("2026-12-01", "2026-11-01")).toEqual([]);
    expect(businessDaysBetween("2026-01-01", "2026-12-31")).toHaveLength(261);
    for (const day of businessDaysBetween("2019-12-20", "2020-01-10")) {
      expect(isWeekday(day)).toBe(true);
    }
  });
});

describe("period boundaries", () => {
  it("finds the start and end of calendar periods", () => {
    expect(startOfMonth("2026-11-29")).toBe("2026-11-01");
    expect(endOfMonth("2026-11-29")).toBe("2026-11-30");
    expect(endOfMonth("2024-02-10")).toBe("2024-02-29");
    expect(startOfQuarter("2026-11-29")).toBe("2026-10-01");
    expect(endOfQuarter("2026-11-29")).toBe("2026-12-31");
    expect(startOfQuarter("2026-03-31")).toBe("2026-01-01");
    expect(endOfQuarter("2026-01-01")).toBe("2026-03-31");
    expect(endOfQuarter("2026-05-20")).toBe("2026-06-30");
    expect(endOfQuarter("2026-08-01")).toBe("2026-09-30");
    expect(startOfHalf("2026-06-30")).toBe("2026-01-01");
    expect(endOfHalf("2026-06-30")).toBe("2026-06-30");
    expect(startOfHalf("2026-07-01")).toBe("2026-07-01");
    expect(endOfHalf("2026-07-01")).toBe("2026-12-31");
    expect(startOfYear("2026-11-29")).toBe("2026-01-01");
    expect(endOfYear("2026-11-29")).toBe("2026-12-31");
    expect(endOfPeriod("2026-11-29", "monthly")).toBe("2026-11-30");
    expect(endOfPeriod("2026-11-29", "quarterly")).toBe("2026-12-31");
    expect(endOfPeriod("2026-05-29", "semiannual")).toBe("2026-06-30");
    expect(endOfPeriod("2026-05-29", "annual")).toBe("2026-12-31");
  });

  it("identifies the period a date belongs to", () => {
    expect(periodId("2026-11-29", "monthly")).toBe("2026-11");
    expect(periodId("2026-11-29", "quarterly")).toBe("2026-Q4");
    expect(periodId("2026-03-31", "quarterly")).toBe("2026-Q1");
    expect(periodId("2026-04-01", "quarterly")).toBe("2026-Q2");
    expect(periodId("2026-06-30", "semiannual")).toBe("2026-H1");
    expect(periodId("2026-07-01", "semiannual")).toBe("2026-H2");
    expect(periodId("2026-11-29", "annual")).toBe("2026");
    expect(isSamePeriod("2026-10-01", "2026-12-31", "quarterly")).toBe(true);
    expect(isSamePeriod("2026-09-30", "2026-10-01", "quarterly")).toBe(false);
    expect(isSamePeriod("2026-12-31", "2027-01-04", "annual")).toBe(false);
    expect(isSamePeriod("2025-11-30", "2026-11-30", "monthly")).toBe(false);
  });

  it("detects period ends from the next trading date", () => {
    // Friday 30 Oct 2026 is the last trading day of October; Monday 2 Nov follows.
    expect(isPeriodEnd("2026-10-30", "2026-11-02", "monthly")).toBe(true);
    expect(isPeriodEnd("2026-10-29", "2026-10-30", "monthly")).toBe(false);
    expect(isPeriodEnd("2026-10-30", "2026-11-02", "quarterly")).toBe(false);
    expect(isPeriodEnd("2026-09-30", "2026-10-01", "quarterly")).toBe(true);
    expect(isPeriodEnd("2026-06-30", "2026-07-01", "semiannual")).toBe(true);
    expect(isPeriodEnd("2026-09-30", "2026-10-01", "semiannual")).toBe(false);
    expect(isPeriodEnd("2026-12-31", "2027-01-04", "annual")).toBe(true);
    expect(isPeriodEnd("2026-12-31", "2027-01-04", "monthly")).toBe(true);
    // A holiday on the calendar month end: the last *trading* day is earlier.
    expect(isPeriodEnd("2026-12-30", "2027-01-04", "annual")).toBe(true);
  });

  it("does not call the most recent date a period end before a later date proves it", () => {
    expect(isPeriodEnd("2026-11-30", null, "monthly")).toBe(false);
  });

  it("detects period ends from the calendar alone", () => {
    // 31 Oct 2026 is a Saturday, so Friday 30 Oct is the last business day of the month.
    expect(isLastBusinessDayOfPeriod("2026-10-30", "monthly")).toBe(true);
    expect(isLastBusinessDayOfPeriod("2026-10-31", "monthly")).toBe(false);
    expect(isLastBusinessDayOfPeriod("2026-10-29", "monthly")).toBe(false);
    expect(isLastBusinessDayOfPeriod("2026-11-30", "monthly")).toBe(true);
    expect(isLastBusinessDayOfPeriod("2026-11-30", "quarterly")).toBe(false);
    expect(isLastBusinessDayOfPeriod("2026-12-31", "quarterly")).toBe(true);
    expect(isLastBusinessDayOfPeriod("2026-06-30", "semiannual")).toBe(true);
    expect(isLastBusinessDayOfPeriod("2026-12-31", "annual")).toBe(true);
    // 31 Dec 2028 is a Sunday.
    expect(isLastBusinessDayOfPeriod("2028-12-29", "annual")).toBe(true);
  });
});

describe("lookbackDate", () => {
  const asOf = "2026-11-27";

  it("returns the look-back date of each period", () => {
    expect(lookbackDate("1D", asOf)).toBe("2026-11-26");
    expect(lookbackDate("1W", asOf)).toBe("2026-11-20");
    expect(lookbackDate("1M", asOf)).toBe("2026-10-27");
    expect(lookbackDate("3M", asOf)).toBe("2026-08-27");
    expect(lookbackDate("6M", asOf)).toBe("2026-05-27");
    expect(lookbackDate("YTD", asOf)).toBe("2025-12-31");
    expect(lookbackDate("1Y", asOf)).toBe("2025-11-27");
    expect(lookbackDate("5Y", asOf)).toBe("2021-11-27");
    expect(lookbackDate("ALL", asOf)).toBeNull();
  });

  it("clamps to the end of shorter months", () => {
    expect(lookbackDate("1M", "2026-03-31")).toBe("2026-02-28");
    expect(lookbackDate("3M", "2026-05-31")).toBe("2026-02-28");
    expect(lookbackDate("1Y", "2024-02-29")).toBe("2023-02-28");
  });

  it("uses the previous year end for YTD even on 1 January", () => {
    expect(lookbackDate("YTD", "2026-01-01")).toBe("2025-12-31");
    expect(lookbackDate("YTD", "2026-12-31")).toBe("2025-12-31");
  });
});
