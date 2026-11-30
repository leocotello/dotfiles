import { describe, expect, it } from "vitest";

import {
  addDays,
  addMonths,
  addYears,
  diffInDays,
  formatLongDate,
  fromDayNumber,
  isValidISODate,
  lookbackDate,
  periodIndex,
  toDayNumber,
  yearFraction,
} from "./dates";

const MS_PER_DAY = 86_400_000;

describe("day numbers", () => {
  it("agree with the JavaScript calendar on every day from 1969 to 2101", () => {
    const start = Date.UTC(1969, 0, 1) / MS_PER_DAY;
    const end = Date.UTC(2101, 0, 1) / MS_PER_DAY;
    for (let day = start; day <= end; day += 1) {
      const iso = new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
      expect(toDayNumber(iso)).toBe(day);
      expect(fromDayNumber(day)).toBe(iso);
    }
  });

  it("anchor at 1970-01-01 and handle century leap rules", () => {
    expect(toDayNumber("1970-01-01")).toBe(0);
    expect(fromDayNumber(0)).toBe("1970-01-01");
    expect(addDays("2000-02-28", 1)).toBe("2000-02-29"); // 2000 is a leap year
    expect(addDays("2100-02-28", 1)).toBe("2100-03-01"); // 2100 is not
    expect(addDays("2024-12-31", 1)).toBe("2025-01-01");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
    expect(diffInDays("2024-01-01", "2024-12-31")).toBe(365);
    expect(diffInDays("2024-03-10", "2024-03-01")).toBe(-9);
  });
});

describe("isValidISODate", () => {
  it("accepts real calendar dates only", () => {
    expect(isValidISODate("2024-02-29")).toBe(true);
    expect(isValidISODate("2023-02-29")).toBe(false);
    expect(isValidISODate("2024-13-01")).toBe(false);
    expect(isValidISODate("2024-04-31")).toBe(false);
    expect(isValidISODate("2024-1-1")).toBe(false);
    expect(isValidISODate("2024-01-01T00:00:00Z")).toBe(false);
    expect(isValidISODate(20240101)).toBe(false);
    expect(isValidISODate(null)).toBe(false);
  });
});

describe("month and year arithmetic", () => {
  it("clamps to the end of shorter months", () => {
    expect(addMonths("2024-03-31", -1)).toBe("2024-02-29");
    expect(addMonths("2023-03-31", -1)).toBe("2023-02-28");
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2024-08-31", 1)).toBe("2024-09-30");
    expect(addMonths("2024-01-15", -1)).toBe("2023-12-15");
    expect(addMonths("2024-11-30", 3)).toBe("2025-02-28");
    expect(addYears("2024-02-29", -1)).toBe("2023-02-28");
    expect(addYears("2024-02-29", 4)).toBe("2028-02-29");
  });

  it("counts years as whole anniversaries plus the elapsed share of the next", () => {
    expect(yearFraction("2023-01-15", "2025-01-15")).toBe(2);
    expect(yearFraction("2023-03-31", "2024-03-31")).toBe(1);
    expect(yearFraction("2024-02-29", "2025-02-28")).toBe(1);
    expect(yearFraction("2022-01-01", "2023-07-01")).toBeCloseTo(1 + 181 / 365, 15);
    expect(yearFraction("2024-01-01", "2024-07-01")).toBeCloseTo(182 / 366, 15);
    expect(yearFraction("2024-01-01", "2024-01-01")).toBe(0);
    expect(yearFraction("2024-01-02", "2024-01-01")).toBe(0);
  });
});

describe("lookbackDate", () => {
  it("matches the period definitions", () => {
    expect(lookbackDate("1D", "2024-03-01")).toBe("2024-02-29");
    expect(lookbackDate("1W", "2024-03-05")).toBe("2024-02-27");
    expect(lookbackDate("1M", "2024-03-31")).toBe("2024-02-29");
    expect(lookbackDate("3M", "2024-05-31")).toBe("2024-02-29");
    expect(lookbackDate("6M", "2024-08-31")).toBe("2024-02-29");
    expect(lookbackDate("YTD", "2024-01-02")).toBe("2023-12-31");
    expect(lookbackDate("YTD", "2024-12-31")).toBe("2023-12-31");
    expect(lookbackDate("1Y", "2024-02-29")).toBe("2023-02-28");
    expect(lookbackDate("5Y", "2024-02-29")).toBe("2019-02-28");
    expect(lookbackDate("ALL", "2024-02-29")).toBeNull();
  });
});

describe("periodIndex", () => {
  it("changes exactly at month / quarter / half-year / year boundaries", () => {
    const same = (a: string, b: string, frequency: Parameters<typeof periodIndex>[1]) =>
      periodIndex(a, frequency) === periodIndex(b, frequency);

    expect(same("2024-03-01", "2024-03-31", "monthly")).toBe(true);
    expect(same("2024-03-31", "2024-04-01", "monthly")).toBe(false);
    expect(same("2024-01-01", "2024-03-31", "quarterly")).toBe(true);
    expect(same("2024-03-31", "2024-04-01", "quarterly")).toBe(false);
    expect(same("2024-01-01", "2024-06-30", "semiannual")).toBe(true);
    expect(same("2024-06-30", "2024-07-01", "semiannual")).toBe(false);
    expect(same("2024-01-01", "2024-12-31", "annual")).toBe(true);
    expect(same("2024-12-31", "2025-01-01", "annual")).toBe(false);
    // Consecutive periods have consecutive numbers, across year ends too.
    expect(periodIndex("2025-01-10", "monthly") - periodIndex("2024-12-10", "monthly")).toBe(1);
    expect(periodIndex("2025-01-10", "quarterly") - periodIndex("2024-12-10", "quarterly")).toBe(1);
    expect(periodIndex("2025-01-10", "semiannual") - periodIndex("2024-12-10", "semiannual")).toBe(
      1,
    );
  });
});

describe("formatLongDate", () => {
  it("writes the date out", () => {
    expect(formatLongDate("2024-03-28")).toBe("28 March 2024");
    expect(formatLongDate("2020-01-02")).toBe("2 January 2020");
  });
});
