import { describe, expect, it } from "vitest";

import {
  EMPTY_VALUE,
  MINUS_SIGN,
  formatCompactCount,
  formatCompactCurrency,
  formatCount,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatIndexLevel,
  formatMarketCap,
  formatNumber,
  formatPercent,
  formatPrice,
  formatRelativeTime,
  formatSignedNumber,
  formatSignedPercent,
  formatWeight,
  pluralize,
  trendOf,
} from "./format";

describe("missing values", () => {
  it("renders an em dash instead of inventing a number", () => {
    for (const value of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(formatPercent(value)).toBe(EMPTY_VALUE);
      expect(formatSignedPercent(value)).toBe(EMPTY_VALUE);
      expect(formatIndexLevel(value)).toBe(EMPTY_VALUE);
      expect(formatCurrency(value, "USD")).toBe(EMPTY_VALUE);
      expect(formatPrice(value, "USD")).toBe(EMPTY_VALUE);
      expect(formatMarketCap(value, "USD")).toBe(EMPTY_VALUE);
      expect(formatCompactCount(value)).toBe(EMPTY_VALUE);
      expect(formatCount(value)).toBe(EMPTY_VALUE);
      expect(formatWeight(value)).toBe(EMPTY_VALUE);
    }
    expect(formatDate(null)).toBe(EMPTY_VALUE);
    expect(formatDate("not-a-date")).toBe(EMPTY_VALUE);
    expect(formatDateTime(undefined)).toBe(EMPTY_VALUE);
    expect(formatRelativeTime(null)).toBe(EMPTY_VALUE);
    expect(EMPTY_VALUE).toBe("—");
  });
});

describe("percentages", () => {
  it("formats fractions as percentages", () => {
    expect(formatPercent(0.1234)).toBe("12.34%");
    expect(formatPercent(1)).toBe("100.00%");
    expect(formatPercent(0.5, 0)).toBe("50%");
    expect(formatPercent(12.3456, 1)).toBe("1,234.6%");
    expect(formatWeight(0.125)).toBe("12.50%");
    expect(formatWeight(1 / 3, 1)).toBe("33.3%");
  });

  it("uses a real minus sign for negatives", () => {
    expect(MINUS_SIGN).toBe("−");
    expect(formatPercent(-0.05)).toBe("−5.00%");
    expect(formatSignedPercent(-0.2567)).toBe("−25.67%");
    expect(formatSignedPercent(-0.2567)).not.toContain("-");
  });

  it("shows an explicit plus on gains and no sign on zero", () => {
    expect(formatSignedPercent(0.1234)).toBe("+12.34%");
    expect(formatSignedPercent(0)).toBe("0.00%");
    expect(formatSignedPercent(2.5, 1)).toBe("+250.0%");
  });

  it("never shows a signed zero for values that round to zero", () => {
    expect(formatSignedPercent(-0.00001)).toBe("0.00%");
    expect(formatSignedPercent(0.00004)).toBe("0.00%");
    expect(formatPercent(-0.00001)).toBe("0.00%");
    expect(formatSignedPercent(-0)).toBe("0.00%");
    expect(formatSignedPercent(-0.0004, 1)).toBe("0.0%");
    expect(formatSignedPercent(0.00006)).toBe("+0.01%");
    expect(formatSignedPercent(-0.00006)).toBe("−0.01%");
  });
});

describe("trendOf", () => {
  it("matches what the formatted value shows", () => {
    expect(trendOf(0.0123)).toBe("up");
    expect(trendOf(-0.0123)).toBe("down");
    expect(trendOf(0)).toBe("flat");
    expect(trendOf(0.00004)).toBe("flat");
    expect(trendOf(-0.00004)).toBe("flat");
    expect(trendOf(0.00006)).toBe("up");
    expect(trendOf(null)).toBe("flat");
    expect(trendOf(undefined)).toBe("flat");
    expect(trendOf(0.0004, 1)).toBe("flat");
  });
});

describe("numbers and index levels", () => {
  it("formats index levels with separators and two decimals", () => {
    expect(formatIndexLevel(1000)).toBe("1,000.00");
    expect(formatIndexLevel(1234.567)).toBe("1,234.57");
    expect(formatIndexLevel(987.6)).toBe("987.60");
    expect(formatIndexLevel(12345.678, 1)).toBe("12,345.7");
  });

  it("formats plain and signed numbers", () => {
    expect(formatNumber(1234.5)).toBe("1,234.50");
    expect(formatNumber(-1234.5, 0)).toBe("−1,235");
    expect(formatSignedNumber(12.3)).toBe("+12.30");
    expect(formatSignedNumber(-4)).toBe("−4.00");
    expect(formatSignedNumber(0)).toBe("0.00");
    expect(formatSignedNumber(-0.001)).toBe("0.00");
  });

  it("formats counts", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(12345)).toBe("12,345");
    expect(formatCount(12.6)).toBe("13");
    expect(formatCompactCount(0)).toBe("0");
    expect(formatCompactCount(950)).toBe("950");
    expect(formatCompactCount(1234)).toBe("1.2K");
    expect(formatCompactCount(15300)).toBe("15.3K");
    expect(formatCompactCount(3400000)).toBe("3.4M");
    expect(formatCompactCount(2000)).toBe("2K");
  });

  it("pluralizes", () => {
    expect(pluralize(1, "company", "companies")).toBe("1 company");
    expect(pluralize(12, "company", "companies")).toBe("12 companies");
    expect(pluralize(0, "follower")).toBe("0 followers");
    expect(pluralize(1234, "follower")).toBe("1,234 followers");
  });
});

describe("currency", () => {
  it("formats money with the currency's own symbol and minor units", () => {
    expect(formatCurrency(1234.5, "USD")).toBe("$1,234.50");
    expect(formatCurrency(1234.5, "EUR")).toBe("€1,234.50");
    expect(formatCurrency(1234.5, "GBP")).toBe("£1,234.50");
    expect(formatCurrency(1234.5, "BRL")).toBe("R$1,234.50");
    expect(formatCurrency(1234.5, "JPY")).toBe("¥1,235");
    expect(formatCurrency(-1234.5, "USD")).toBe("−$1,234.50");
    expect(formatCurrency(1234.5678, "USD", 4)).toBe("$1,234.5678");
    expect(formatCurrency(1234.5, "USD", 0)).toBe("$1,235");
  });

  it("falls back to the raw code for something that is not a currency", () => {
    expect(formatCurrency(1234.5, "not-a-currency")).toBe("1,234.50 not-a-currency");
    expect(formatCompactCurrency(1_500_000, "not-a-currency")).toBe("1.5M not-a-currency");
  });

  it("keeps precision for sub-unit prices", () => {
    expect(formatPrice(182.5, "USD")).toBe("$182.50");
    expect(formatPrice(0.1234, "USD")).toBe("$0.1234");
    expect(formatPrice(0, "USD")).toBe("$0.00");
    expect(formatPrice(7203, "JPY")).toBe("¥7,203");
  });

  it("formats large amounts compactly", () => {
    expect(formatCompactCurrency(2_810_000_000_000, "USD")).toBe("$2.81T");
    expect(formatCompactCurrency(950_300_000, "USD")).toBe("$950M");
    expect(formatCompactCurrency(12_400_000_000, "USD")).toBe("$12.4B");
    expect(formatMarketCap(412_000_000_000, "BRL")).toBe("R$412B");
    expect(formatMarketCap(51_200_000_000_000, "JPY")).toBe("¥51.2T");
    expect(formatMarketCap(85_000_000_000, "EUR")).toBe("€85B");
  });
});

describe("dates", () => {
  it("formats ISO dates exactly as written", () => {
    expect(formatDate("2026-11-29")).toBe("Nov 29, 2026");
    expect(formatDate("2026-11-29", "short")).toBe("Nov 29");
    expect(formatDate("2026-11-29", "long")).toBe("November 29, 2026");
    expect(formatDate("2026-11-29", "monthYear")).toBe("Nov 2026");
    expect(formatDate("2026-11-29", "weekday")).toBe("Sun, Nov 29");
    expect(formatDate("2026-01-01")).toBe("Jan 1, 2026");
    expect(formatDate("2025-12-31")).toBe("Dec 31, 2025");
  });

  it("ignores the timezone argument for ISO dates (they have no time)", () => {
    expect(formatDate("2026-01-01", "medium", "America/Los_Angeles")).toBe("Jan 1, 2026");
    expect(formatDate("2026-01-01", "medium", "Pacific/Auckland")).toBe("Jan 1, 2026");
  });

  it("formats instants in UTC by default and in a given zone on request", () => {
    const instant = new Date("2026-11-29T23:30:00Z");
    expect(formatDate(instant)).toBe("Nov 29, 2026");
    expect(formatDate(instant.getTime())).toBe("Nov 29, 2026");
    expect(formatDate(instant, "medium", "Asia/Tokyo")).toBe("Nov 30, 2026");
    expect(formatDate(new Date(Number.NaN))).toBe(EMPTY_VALUE);
  });

  it("formats date-times on a 24-hour clock with the zone", () => {
    expect(formatDateTime(new Date("2026-11-29T14:05:00Z"))).toBe("Nov 29, 2026, 14:05 UTC");
    expect(formatDateTime(new Date("2026-11-29T00:07:00Z"))).toBe("Nov 29, 2026, 00:07 UTC");
    expect(formatDateTime(new Date("2026-11-29T14:05:00Z"), "America/New_York")).toBe(
      "Nov 29, 2026, 09:05 EST",
    );
  });
});

describe("formatRelativeTime", () => {
  const now = new Date("2026-11-29T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  it("steps through just now, minutes, hours, days, weeks and then a date", () => {
    expect(formatRelativeTime(ago(0), now)).toBe("just now");
    expect(formatRelativeTime(ago(59_000), now)).toBe("just now");
    expect(formatRelativeTime(ago(minute), now)).toBe("1m ago");
    expect(formatRelativeTime(ago(59 * minute), now)).toBe("59m ago");
    expect(formatRelativeTime(ago(hour), now)).toBe("1h ago");
    expect(formatRelativeTime(ago(23 * hour), now)).toBe("23h ago");
    expect(formatRelativeTime(ago(day), now)).toBe("1d ago");
    expect(formatRelativeTime(ago(6 * day), now)).toBe("6d ago");
    expect(formatRelativeTime(ago(7 * day), now)).toBe("1w ago");
    expect(formatRelativeTime(ago(34 * day), now)).toBe("4w ago");
    expect(formatRelativeTime(ago(35 * day), now)).toBe("Oct 25, 2026");
    expect(formatRelativeTime(ago(400 * day), now)).toBe("Oct 25, 2025");
  });

  it("accepts epoch milliseconds and treats future instants as just now", () => {
    expect(formatRelativeTime(now.getTime() - 5 * minute, now.getTime())).toBe("5m ago");
    expect(formatRelativeTime(new Date(now.getTime() + 30_000), now)).toBe("just now");
  });
});
