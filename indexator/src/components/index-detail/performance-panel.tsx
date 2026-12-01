"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { PerformanceChart, type PerformanceSeries } from "@/components/charts";
import {
  Button,
  Card,
  DataBadge,
  Delta,
  Disclaimer,
  SegmentedControl,
  Stat,
  Switch,
  Tooltip,
} from "@/components/ui";
import { RETURN_TYPES } from "@/lib/domain/methodology";
import type { PeriodKey, ReturnType } from "@/lib/engine/types";
import type { IndexBenchmarkInfo, IndexPerformance } from "@/lib/indices/types";
import { EMPTY_VALUE, formatDate, formatIndexLevel, formatPercent } from "@/lib/utils/format";

import { loadIndexChartAction } from "./actions";
import {
  chartDataKey,
  chartStateSearch,
  decodeChartPayload,
  parseChartState,
  type ChartDefaults,
  type ChartPayload,
  type ChartState,
} from "./chart-payload";

const RETURN_STATS: readonly { period: PeriodKey; label: string }[] = [
  { period: "1D", label: "1 day" },
  { period: "1W", label: "1 week" },
  { period: "1M", label: "1 month" },
  { period: "YTD", label: "Year to date" },
  { period: "1Y", label: "1 year" },
  { period: "ALL", label: "All time" },
];

const RETURN_TYPE_OPTIONS = [
  { value: "total", label: "Total return" },
  { value: "price", label: "Price return" },
] as const;

export interface PerformancePanelProps {
  slug: string;
  name: string;
  currency: string;
  baseValue: number;
  performance: IndexPerformance;
  benchmark: IndexBenchmarkInfo | null;
  defaults: ChartDefaults;
  /** Chart data for the state the page was requested with. */
  initialChart: ChartPayload;
  /** `chartDataKey` of the state `initialChart` was loaded for. */
  initialKey: string;
  /** Zone the intraday axis is shown in. */
  timeZone: string;
}

function ReturnFigure({ value }: { value: number | null }) {
  if (value !== null) return <Delta value={value} size="md" className="xl:text-lg" />;
  return (
    <Tooltip content="Not enough history">
      <span tabIndex={0} className="cursor-help rounded-sm text-ink-tertiary focus-ring">
        <span aria-hidden>{EMPTY_VALUE}</span>
        <span className="sr-only">Not enough history</span>
      </span>
    </Tooltip>
  );
}

/**
 * The performance block of an index page: level, period returns, the chart with its period,
 * return-type and benchmark controls, and the risk figures.
 *
 * The three controls live in the URL (`?period=&return=&benchmark=`) through `history.pushState`,
 * so a view can be shared and the back button steps through them without a page load. One payload
 * holds a return type's whole history: a period change is instant, a return-type or benchmark
 * change fetches once and keeps the previous chart on screen, dimmed, until the data arrives.
 */
export function PerformancePanel({
  slug,
  name,
  currency,
  baseValue,
  performance,
  benchmark,
  defaults,
  initialChart,
  initialKey,
  timeZone,
}: PerformancePanelProps) {
  const searchParams = useSearchParams();
  const state = parseChartState((param) => searchParams.get(param), defaults);
  const key = chartDataKey(state);

  const [loaded, setLoaded] = useState<Record<string, ChartPayload>>({});
  const [shownKey, setShownKey] = useState(initialKey);
  const [failedKey, setFailedKey] = useState<string | null>(null);

  const lookup = (wanted: string) =>
    loaded[wanted] ?? (wanted === initialKey ? initialChart : undefined);
  const current = lookup(key);
  const chart = current ?? lookup(shownKey) ?? initialChart;
  const failed = !current && failedKey === key;
  const loading = !current && !failed;

  const { returnType, benchmark: wantsBenchmark } = state;
  useEffect(() => {
    if (!loading) return;
    let cancelled = false;
    loadIndexChartAction({ slug, returnType, benchmark: wantsBenchmark })
      .then((result) => {
        if (cancelled) return;
        if (result.ok) {
          setLoaded((previous) => ({ ...previous, [key]: result.chart }));
          setShownKey(key);
        } else {
          setFailedKey(key);
        }
      })
      .catch(() => {
        if (!cancelled) setFailedKey(key);
      });
    return () => {
      cancelled = true;
    };
  }, [loading, key, slug, returnType, wantsBenchmark]);

  function update(patch: Partial<ChartState>) {
    const next = { ...state, ...patch };
    const search = chartStateSearch(next, defaults, window.location.search);
    window.history.pushState(null, "", `${window.location.pathname}${search}`);
    const nextKey = chartDataKey(next);
    if (lookup(nextKey)) setShownKey(nextKey);
    if (failedKey !== null) setFailedKey(null);
  }

  const decoded = useMemo(() => decodeChartPayload(chart), [chart]);
  const series = useMemo(() => {
    const lines: PerformanceSeries[] = [
      { id: slug, label: name, points: decoded.points, intraday: chart.intraday ?? undefined },
    ];
    if (decoded.benchmark && chart.benchmark) {
      lines.push({
        id: chart.benchmark.id,
        label: chart.benchmark.shortName,
        color: "muted",
        points: decoded.benchmark,
      });
    }
    return lines;
  }, [slug, name, decoded, chart]);

  const stats = returnType === "total" ? performance.total : performance.price;
  const returnLabel = RETURN_TYPES[returnType].label;
  const chartReturnBadge = chart.returnType === "total" ? "total-return" : "price-return";
  const benchmarkMissing = wantsBenchmark && current !== undefined && current.benchmark === null;

  return (
    <div className="flex flex-col gap-6">
      {/* The level sits above the period returns: beside it (and the app sidebar) six columns
          are too narrow for figures such as "+126.59%". */}
      <div className="flex flex-col gap-5">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="eyebrow text-ink-tertiary">Index level</span>
            <DataBadge
              kind={returnType === "total" ? "total-return" : "price-return"}
              size="sm"
              short
            />
            {chart.provenance.isDemo ? <DataBadge kind="demo" size="sm" /> : null}
          </div>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span
              data-testid="index-level"
              className="text-3xl font-semibold tracking-tight text-ink tabular-nums"
            >
              {formatIndexLevel(stats.value)}
            </span>
            <Delta value={stats.returns["1D"]} variant="pill" suffix="1D" />
          </div>
          <p className="text-xs text-pretty text-ink-tertiary">
            {`${returnLabel} in ${currency}, as of ${formatDate(stats.asOf)}. Started at ${formatIndexLevel(baseValue, 0)} on ${formatDate(performance.effectiveStart)}.`}
          </p>
        </div>

        <dl className="grid grid-cols-[repeat(3,minmax(min-content,1fr))] gap-x-5 gap-y-4 xl:grid-cols-[repeat(6,minmax(min-content,1fr))] xl:gap-x-7">
          {RETURN_STATS.map((item) => (
            <Stat
              key={item.period}
              definition
              size="sm"
              label={item.label}
              value={<ReturnFigure value={stats.returns[item.period]} />}
            />
          ))}
        </dl>
      </div>

      <Card padding="none" className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <SegmentedControl
            aria-label="Return type"
            size="sm"
            options={RETURN_TYPE_OPTIONS}
            value={returnType}
            onValueChange={(value: ReturnType) => update({ returnType: value })}
          />
          {benchmark ? (
            <Switch
              label={`Compare with ${benchmark.shortName}`}
              checked={wantsBenchmark}
              onCheckedChange={(checked) => update({ benchmark: checked })}
            />
          ) : null}
        </div>

        {failed ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-sunken px-4 py-3 text-sm text-ink-secondary"
          >
            <span>This view could not be loaded. The chart still shows the previous one.</span>
            <Button size="sm" variant="outline" onClick={() => setFailedKey(null)}>
              Try again
            </Button>
          </div>
        ) : null}

        <PerformanceChart
          label={`${name} performance`}
          series={series}
          period={state.period}
          onPeriodChange={(period) => update({ period })}
          mode={chart.benchmark ? "percent" : "level"}
          liveFrom={performance.liveFrom}
          loading={loading}
          timeZone={timeZone}
          caption={
            <>
              {chart.provenance.isDemo ? <DataBadge kind="demo" size="sm" /> : null}
              <DataBadge kind={chartReturnBadge} size="sm" />
              {performance.hasBacktest ? <DataBadge kind="backtest" size="sm" /> : null}
              {performance.hasLive ? <DataBadge kind="live" size="sm" /> : null}
              <span>
                {`As of ${formatDate(chart.asOf)} · ${chart.provenance.source} · ${currency}`}
              </span>
            </>
          }
        />

        <p aria-live="polite" className="sr-only">
          {loading ? "Loading chart data" : ""}
        </p>
        {chart.benchmark ? (
          <p className="text-xs text-pretty text-ink-tertiary">
            {`${chart.benchmark.name} is ${chart.benchmark.note}. Both lines start at 0% on the first day of the selected period.`}
          </p>
        ) : null}
        {benchmarkMissing ? (
          <p role="status" className="text-sm text-ink-secondary">
            {`There is no ${benchmark?.shortName ?? "benchmark"} data for this index's history, so only the index is shown.`}
          </p>
        ) : null}
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        <RiskFigure
          label="Volatility"
          value={formatPercent(stats.annualizedVolatility)}
          explanation="How much the level swings from day to day, scaled to a year. Higher means a bumpier ride."
        />
        <RiskFigure
          label="Max drawdown"
          value={formatPercent(stats.maxDrawdown)}
          explanation="The largest fall from a high point to a later low anywhere in this record."
        />
        <RiskFigure
          label="Since publication"
          value={<Delta value={stats.liveReturn} size="lg" />}
          explanation={
            performance.liveFrom === null
              ? "Not published yet, so every value shown is a hypothetical backtest."
              : performance.hasLive
                ? `Change since the index was published on ${formatDate(performance.liveFrom)}. Earlier values are a backtest.`
                : `Published on ${formatDate(performance.liveFrom)}. No trading day has closed since, so everything shown is still a backtest.`
          }
        />
      </div>

      <div className="flex flex-col gap-2">
        {performance.hasBacktest ? <Disclaimer preset="backtest" /> : null}
        {chart.provenance.isDemo ? <Disclaimer preset="demo" /> : null}
      </div>
    </div>
  );
}

function RiskFigure({
  label,
  value,
  explanation,
}: {
  label: string;
  value: React.ReactNode;
  explanation: string;
}) {
  return (
    <Card tone="sunken" padding="sm" className="flex flex-col gap-2">
      <Stat size="sm" label={label} value={value} />
      <p className="text-sm text-pretty text-ink-secondary">{explanation}</p>
    </Card>
  );
}
