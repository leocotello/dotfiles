"use client";

import { PerformanceChart, type IntradayPoint } from "@/components/charts";
import type { ValuePoint } from "@/lib/engine";
import { formatPrice } from "@/lib/utils/format";

export interface PriceChartProps {
  /** Ticker, used as the series label. */
  ticker: string;
  companyName: string;
  currency: string;
  /** Daily closing prices (split-adjusted), ascending. */
  points: readonly ValuePoint[];
  /** The latest session, starting at the previous close; `null` when the source has none. */
  intraday: readonly IntradayPoint[] | null;
  /** Exchange time zone for the intraday axis. */
  timeZone: string;
  caption: React.ReactNode;
}

/** A company's closing-price history with the standard period control (1D … ALL). */
export function PriceChart({
  ticker,
  companyName,
  currency,
  points,
  intraday,
  timeZone,
  caption,
}: PriceChartProps) {
  return (
    <PerformanceChart
      label={`${companyName} share price`}
      series={[
        {
          id: ticker,
          label: `${ticker} close`,
          points: [...points],
          intraday: intraday ? [...intraday] : undefined,
        },
      ]}
      defaultPeriod="1Y"
      formatValue={(value) => formatPrice(value, currency)}
      timeZone={timeZone}
      caption={caption}
      emptyTitle="No price history yet"
      emptyBody="The chart appears once there are at least two days of closing prices for this company."
    />
  );
}
