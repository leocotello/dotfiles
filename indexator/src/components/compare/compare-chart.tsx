"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useTransition } from "react";

import { PerformanceChart, type ChartColor, type PerformanceSeries } from "@/components/charts";
import { DataBadge, SegmentedControl } from "@/components/ui";
import { isPeriodKey } from "@/lib/domain/methodology";
import type { ISODate, PeriodKey, ReturnType } from "@/lib/engine/types";
import { formatDate } from "@/lib/utils/format";

import { compareHref } from "./params";

export interface CompareSeries {
  id: string;
  label: string;
  color: ChartColor;
  liveFrom: ISODate | null;
  points: readonly { date: ISODate; value: number }[];
}

const RETURN_OPTIONS = [
  { value: "total", label: "Total return" },
  { value: "price", label: "Price return" },
] as const;

/**
 * The rebased comparison chart. The period lives in `?period=` and changes without a server round
 * trip (the whole history is on the page); the return type lives in `?return=` and reloads the data.
 */
export function CompareChart({
  slugs,
  series,
  returnType,
  initialPeriod,
  commonStart,
  asOf,
  isDemo,
  hasBacktest,
}: {
  slugs: readonly string[];
  series: readonly CompareSeries[];
  returnType: ReturnType;
  initialPeriod: PeriodKey;
  commonStart: ISODate | null;
  asOf: ISODate | null;
  isDemo: boolean;
  hasBacktest: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const fromUrl = searchParams.get("period");
  const period = isPeriodKey(fromUrl) ? fromUrl : initialPeriod;

  function changePeriod(next: PeriodKey) {
    window.history.replaceState(null, "", compareHref(slugs, { period: next, returnType }));
  }

  function changeReturnType(next: string) {
    const wanted: ReturnType = next === "price" ? "price" : "total";
    if (wanted === returnType) return;
    startTransition(() => {
      router.replace(compareHref(slugs, { period, returnType: wanted }), { scroll: false });
    });
  }

  const chartSeries = useMemo<PerformanceSeries[]>(
    () =>
      series.map((item) => ({
        id: item.id,
        label: item.label,
        color: item.color,
        liveFrom: item.liveFrom,
        points: [...item.points],
      })),
    [series],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          aria-label="Return type"
          size="sm"
          value={returnType}
          onValueChange={changeReturnType}
          options={RETURN_OPTIONS.map((option) => ({ ...option }))}
        />
        <p className="text-xs text-ink-tertiary">
          {commonStart
            ? `Rebased from ${formatDate(commonStart)}, the first day every index has a value`
            : "No common history yet"}
          {asOf ? ` · as of ${formatDate(asOf)}` : ""}
        </p>
      </div>
      <PerformanceChart
        label="Performance of the compared indices"
        series={chartSeries}
        mode="percent"
        period={period}
        onPeriodChange={changePeriod}
        liveFrom={series[0]?.liveFrom ?? null}
        loading={pending}
        emptyTitle="No verified track record yet"
        emptyBody="These indices do not share enough history to compare yet."
        caption={
          <span className="flex flex-wrap items-center gap-1.5">
            <DataBadge kind={returnType === "total" ? "total-return" : "price-return"} size="sm" />
            {hasBacktest ? <DataBadge kind="backtest" size="sm" /> : null}
            {isDemo ? <DataBadge kind="demo" size="sm" /> : null}
          </span>
        }
      />
    </div>
  );
}
