"use client";

import { useState } from "react";

import {
  AllocationBar,
  ChartFrame,
  PerformanceChart,
  type PerformanceMode,
  type ShareDatum,
} from "@/components/charts";
import { Button, DataBadge, SegmentedControl, Slider } from "@/components/ui";
import type { PeriodKey } from "@/lib/engine/types";

import {
  AI_LIVE_FROM,
  aiSeries,
  benchmarkSeries,
  compareSeries,
  YOUNG_LIVE_FROM,
  youngSeries,
} from "./fixtures";

function Provenance({ live = true }: { live?: boolean }) {
  return (
    <>
      <DataBadge kind="demo" size="sm" />
      <DataBadge kind="backtest" size="sm" />
      {live ? <DataBadge kind="live" size="sm" /> : null}
      <DataBadge kind="total-return" short size="sm" />
      <span>Illustrative fixture data · as of Nov 27, 2026</span>
    </>
  );
}

export function HeroPerformanceDemo() {
  const [period, setPeriod] = useState<PeriodKey>("5Y");
  return (
    <ChartFrame
      title="Performance"
      subtitle="Index level, total return, base 1,000"
      caption={<Provenance />}
    >
      <PerformanceChart
        label="The AI Revolution performance"
        series={[aiSeries]}
        period={period}
        onPeriodChange={setPeriod}
        liveFrom={AI_LIVE_FROM}
        timeZone="America/New_York"
      />
    </ChartFrame>
  );
}

export function BenchmarkPerformanceDemo() {
  const [mode, setMode] = useState<PerformanceMode>("percent");
  return (
    <ChartFrame
      title="Against the benchmark"
      subtitle="Both series rebased to 0% at the start of the period"
      actions={
        <SegmentedControl
          aria-label="Chart mode"
          size="sm"
          value={mode}
          onValueChange={setMode}
          options={[
            { value: "percent", label: "Change %" },
            { value: "level", label: "Level" },
          ]}
        />
      }
      caption={<Provenance />}
    >
      <PerformanceChart
        label="The AI Revolution against the S&P 500"
        series={[aiSeries, benchmarkSeries]}
        defaultPeriod="1Y"
        mode={mode}
        liveFrom={AI_LIVE_FROM}
        timeZone="America/New_York"
      />
    </ChartFrame>
  );
}

export function ComparePerformanceDemo() {
  return (
    <ChartFrame
      title="Compare five indices"
      subtitle="Dash patterns tell series apart without colour; tap a legend entry to hide it"
      caption={
        <>
          <DataBadge kind="demo" size="sm" />
          <DataBadge kind="total-return" short size="sm" />
          <span>Illustrative fixture data</span>
        </>
      }
    >
      <PerformanceChart
        label="Comparison of five indices"
        series={compareSeries}
        defaultPeriod="3M"
        mode="percent"
      />
    </ChartFrame>
  );
}

export function YoungPerformanceDemo() {
  return (
    <ChartFrame
      title="A young index"
      subtitle="Periods longer than the history are disabled and explain why"
      caption={<Provenance />}
    >
      <PerformanceChart
        label="Brazil's Hidden Champions performance"
        series={[youngSeries]}
        defaultPeriod="1Y"
        liveFrom={YOUNG_LIVE_FROM}
      />
    </ChartFrame>
  );
}

export function NarrowPerformanceDemo() {
  return (
    <div className="border-line-strong mx-auto w-[320px] max-w-full rounded-xl border border-dashed p-0">
      <ChartFrame title="320px wide" caption={<Provenance />} className="border-0">
        <PerformanceChart
          label="Narrow performance chart"
          series={[aiSeries, benchmarkSeries]}
          defaultPeriod="1Y"
          mode="percent"
          liveFrom={AI_LIVE_FROM}
        />
      </ChartFrame>
    </div>
  );
}

export function StatePerformanceDemos() {
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <ChartFrame title="Loading" subtitle="Nothing to show yet">
        <PerformanceChart label="Loading chart" series={[]} loading plotClassName="h-40" />
      </ChartFrame>
      <ChartFrame title="Refetching" subtitle="Keeps the previous render, dimmed">
        <PerformanceChart
          label="Refetching chart"
          series={[aiSeries]}
          defaultPeriod="6M"
          loading
          liveFrom={AI_LIVE_FROM}
          plotClassName="h-40"
          showReadout={false}
        />
      </ChartFrame>
      <ChartFrame title="Empty" subtitle="Fewer than two days of values">
        <PerformanceChart
          label="Empty chart"
          series={[
            { id: "draft", label: "Draft index", points: [{ date: "2026-11-27", value: 1000 }] },
          ]}
          liveFrom={null}
          plotClassName="h-40"
        />
      </ChartFrame>
    </div>
  );
}

const BUILDER_START: ShareDatum[] = [
  { key: "nvda", label: "NVIDIA", value: 0.3 },
  { key: "msft", label: "Microsoft", value: 0.25 },
  { key: "tsm", label: "TSMC", value: 0.2 },
  { key: "asml", label: "ASML", value: 0.15 },
  { key: "pltr", label: "Palantir", value: 0.1 },
];

export function AllocationEditorDemo() {
  const [rows, setRows] = useState(BUILDER_START);
  const set = (key: string, percent: number) =>
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, value: percent / 100 } : row)),
    );
  return (
    <ChartFrame
      title="Live editing"
      subtitle="The bar follows the sliders; the remainder or the overflow shows in the warning colour"
      actions={
        <Button variant="outline" size="sm" onClick={() => setRows(BUILDER_START)}>
          Reset
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <AllocationBar label="Draft weights" data={rows} editing keepOrder />
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {rows.map((row) => (
            <div key={row.key} className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between text-sm">
                <span className="text-ink">{row.label}</span>
                <span className="text-ink-secondary tabular-nums">
                  {(row.value * 100).toFixed(1)}%
                </span>
              </div>
              <Slider
                aria-label={`Weight of ${row.label}`}
                min={0}
                max={60}
                step={0.5}
                value={Math.round(row.value * 1000) / 10}
                onValueChange={(value) => set(row.key, value)}
                formatValue={(value) => `${value}%`}
              />
            </div>
          ))}
        </div>
      </div>
    </ChartFrame>
  );
}
