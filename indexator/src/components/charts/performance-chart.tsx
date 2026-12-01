"use client";

import { useId, useMemo, useState } from "react";
import { extent } from "d3-array";
import { scaleLinear, scaleUtc, type ScaleLinear, type ScaleTime } from "d3-scale";
import { area as d3area, line as d3line } from "d3-shape";
import { ChartLine } from "lucide-react";

import { Delta } from "@/components/ui/delta";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import type { ISODate, PeriodKey } from "@/lib/engine/types";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatIndexLevel, formatSignedPercent } from "@/lib/utils/format";

import { dateTicks, valueTicks } from "./axis";
import { chartLineColorVar } from "./colors";
import {
  dateTickUnit,
  describeChange,
  estimateTextWidth,
  formatIntradayStamp,
  levelTickFormatter,
  PERIOD_PHRASE,
  percentTickFormatter,
} from "./format";
import { PeriodControl } from "./period-control";
import {
  buildWindow,
  dayMs,
  nearestIndex,
  periodAvailability,
  PERIODS,
  pointAt,
  unionTimes,
  type PerformanceSeries,
  type PeriodAvailability,
  type WindowPoint,
  type WindowSeries,
} from "./performance-model";
import { useElementSize, usePrefersReducedMotion } from "./use-element-size";

export type PerformanceMode = "level" | "percent";

export interface PerformanceChartProps {
  /** Up to five series. The first is the primary one (the readout follows it). */
  series: readonly PerformanceSeries[];
  /** Controlled period. Without it the chart keeps its own, starting at `defaultPeriod`. */
  period?: PeriodKey;
  defaultPeriod?: PeriodKey;
  onPeriodChange?: (period: PeriodKey) => void;
  /** Which periods to offer (default all nine). Periods without data are shown disabled. */
  periods?: readonly PeriodKey[];
  /**
   * `level` draws values; `percent` rebases every series to 0% at the window start (use it when a
   * benchmark or another index is shown).
   */
  mode?: PerformanceMode;
  /**
   * The index's live-tracking start (`publishedAt`). Values before it are a hypothetical backtest
   * and are drawn dashed over a hatched region. `null` = not published yet (all backtest);
   * `undefined` = no backtest/live distinction.
   */
  liveFrom?: ISODate | null;
  /** Provenance row (DataBadges, as-of note) rendered under the chart. */
  caption?: React.ReactNode;
  /** Data is loading: skeleton when there is nothing yet, dimmed previous render otherwise. */
  loading?: boolean;
  emptyTitle?: string;
  emptyBody?: string;
  emptyAction?: React.ReactNode;
  /** Accessible name of the chart ("AI Revolution Index performance"). */
  label: string;
  /** Formats a level (default: index level `1,234.56`). */
  formatValue?: (value: number) => string;
  /** Zone for intraday times (an exchange's IANA zone). */
  timeZone?: string;
  /** Show the value / change readout above the plot. */
  showReadout?: boolean;
  /** Plot height classes (the readout, legend and controls add to it). */
  plotClassName?: string;
  className?: string;
}

const MARGIN = { top: 10, topWithLabels: 26, bottom: 28, gutterGap: 12 };

interface Geometry {
  width: number;
  height: number;
  plotW: number;
  plotH: number;
  top: number;
  x: ScaleTime<number, number>;
  y: ScaleLinear<number, number>;
  yTicks: { position: number; label: string; value: number }[];
  xTicks: { position: number; label: string }[];
}

/**
 * The hero performance chart: one index (plus benchmark or comparisons), nine periods, backtest
 * vs live distinction, crosshair with pointer, touch scrubbing (horizontal only, the page still
 * scrolls vertically) and keyboard (←/→, Shift for bigger steps, Home/End, Esc).
 *
 * @example
 * <PerformanceChart label="AI Revolution performance" liveFrom={index.publishedAt}
 *   series={[{ id: index.slug, label: index.name, points }, { id: "sp500", label: "S&P 500", points: bench, color: "muted" }]}
 *   mode="percent" caption={<DataBadge kind="demo" short />} />
 */
export function PerformanceChart({
  series,
  period: controlledPeriod,
  defaultPeriod = "1Y",
  onPeriodChange,
  periods = PERIODS,
  mode = "level",
  liveFrom,
  caption,
  loading = false,
  emptyTitle = "No verified track record yet",
  emptyBody = "The chart appears once this index has at least two days of prices.",
  emptyAction,
  label,
  formatValue = formatIndexLevel,
  timeZone = "UTC",
  showReadout = true,
  plotClassName = "h-52 sm:h-72 lg:h-80",
  className,
}: PerformanceChartProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [ownPeriod, setOwnPeriod] = useState<PeriodKey>(defaultPeriod);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [active, setActive] = useState<number | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [plotRef, size] = useElementSize<HTMLDivElement>();
  const reducedMotion = usePrefersReducedMotion();

  const primary = series[0];
  const availability = useMemo(() => periodAvailability(primary, periods), [primary, periods]);
  const requested = controlledPeriod ?? ownPeriod;
  const period = effectivePeriod(requested, availability);

  const view = useMemo(
    () => buildWindow(series.slice(0, 5), period, mode, liveFrom),
    [series, period, mode, liveFrom],
  );
  const visible = useMemo(
    () => view.series.filter((item) => !hidden.has(item.id) && item.points.length > 0),
    [view, hidden],
  );
  const times = useMemo(() => unionTimes(visible), [visible]);
  const primaryWindow = view.series[0];
  const hasData = (primaryWindow?.points.length ?? 0) >= 2;
  const regionLiveFrom = primaryWindow?.liveFrom;

  const geometry = useMemo(
    () =>
      computeGeometry(
        size.width,
        size.height,
        visible,
        times,
        mode,
        formatValue,
        view.intraday,
        timeZone,
        regionLiveFrom,
      ),
    [
      size.width,
      size.height,
      visible,
      times,
      mode,
      formatValue,
      view.intraday,
      timeZone,
      regionLiveFrom,
    ],
  );

  const activeTime = active !== null ? times[Math.min(active, times.length - 1)] : undefined;
  const readoutPoint =
    primaryWindow && activeTime !== undefined
      ? pointAt(primaryWindow, activeTime)
      : (primaryWindow?.points[primaryWindow.points.length - 1] ?? null);

  const setPeriod = (next: PeriodKey) => {
    setNotice(null);
    setActive(null);
    if (controlledPeriod === undefined) setOwnPeriod(next);
    onPeriodChange?.(next);
  };

  const toggleSeries = (id: string) => {
    setHidden((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const indexFromClientX = (clientX: number, target: HTMLElement) => {
    if (!geometry || times.length === 0) return null;
    const rect = target.getBoundingClientRect();
    const px = Math.min(Math.max(clientX - rect.left, 0), geometry.plotW);
    return nearestIndex(times, geometry.x.invert(px).getTime());
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse") return;
    setScrubbing(true);
    setActive(indexFromClientX(event.clientX, event.currentTarget));
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" && !scrubbing) return;
    setActive(indexFromClientX(event.clientX, event.currentTarget));
  };
  const endScrub = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.type !== "pointerleave") return;
    setScrubbing(false);
    setActive(null);
  };

  const announce = (index: number) => {
    const t = times[index];
    if (t === undefined) return;
    setAnnouncement(describePoint(visible, t, view.intraday, timeZone, formatValue));
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (times.length === 0) return;
    const last = times.length - 1;
    const current = active ?? last;
    const step = event.shiftKey ? Math.max(1, Math.round(times.length / 10)) : 1;
    let next: number | null = current;
    if (event.key === "ArrowLeft") next = Math.max(0, current - step);
    else if (event.key === "ArrowRight") next = Math.min(last, current + step);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else if (event.key === "Escape") next = null;
    else return;
    event.preventDefault();
    setActive(next);
    if (next !== null) announce(next);
  };

  const descriptionId = `${uid}-desc`;
  const periodNoteId = `${uid}-periods`;
  const unavailable = availability.filter((option) => !option.available);

  if (!hasData && !loading) {
    return (
      <div data-slot="performance-chart" className={cn("flex flex-col gap-4", className)}>
        <EmptyState
          framed
          size="sm"
          icon={<ChartLine />}
          title={emptyTitle}
          body={emptyBody}
          action={emptyAction}
          className={cn(plotClassName, "h-auto min-h-52")}
        />
        {caption ? <ChartCaption>{caption}</ChartCaption> : null}
      </div>
    );
  }

  if (!hasData && loading) {
    return (
      <div data-slot="performance-chart" aria-busy className={cn("flex flex-col gap-4", className)}>
        {showReadout ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-4 w-56" />
          </div>
        ) : null}
        <Skeleton className={cn(plotClassName, "w-full rounded-lg")} />
        <Skeleton className="h-9 w-full rounded-lg sm:w-96" />
      </div>
    );
  }

  const startPoint = primaryWindow.points[0];
  const endPoint = primaryWindow.points[primaryWindow.points.length - 1];
  const showRegion = regionLiveFrom !== undefined;
  const boundaryX =
    geometry && showRegion && regionLiveFrom !== null && regionLiveFrom > startPoint.date
      ? regionLiveFrom > endPoint.date
        ? geometry.plotW
        : geometry.x(dayMs(regionLiveFrom))
      : showRegion && regionLiveFrom === null && geometry
        ? geometry.plotW
        : 0;
  const animateKey = `${period}-${mode}`;

  return (
    <div
      data-slot="performance-chart"
      aria-busy={loading || undefined}
      className={cn("@container min-w-0", className)}
    >
      <div className="flex min-w-0 flex-col gap-4 @xl:grid @xl:grid-cols-[minmax(0,1fr)_auto] @xl:gap-x-6">
        {showReadout ? (
          <Readout
            point={readoutPoint}
            mode={mode}
            formatValue={formatValue}
            scrubbing={activeTime !== undefined}
            intraday={view.intraday}
            timeZone={timeZone}
            period={period}
            showStatus={showRegion}
            seriesKey={view.series.length >= 2 ? primaryWindow : undefined}
          />
        ) : (
          <div />
        )}

        <div className="order-last flex flex-col gap-2 @xl:order-none @xl:col-start-2 @xl:row-start-1 @xl:items-end">
          <PeriodControl
            options={availability.map((option) =>
              option.period === period ? { ...option, available: true } : option,
            )}
            value={period}
            onValueChange={setPeriod}
            onUnavailable={(option) => setNotice(option.reason)}
            fullWidth
            className="@xl:w-auto"
            describedBy={unavailable.length > 0 ? periodNoteId : undefined}
          />
          {unavailable.length > 0 ? (
            <p id={periodNoteId} className="sr-only">
              {`Unavailable: ${unavailable.map((option) => option.period).join(", ")}. ${unavailable[unavailable.length - 1].reason ?? ""}`}
            </p>
          ) : null}
          <p aria-live="polite" className={cn("text-xs text-ink-secondary", !notice && "sr-only")}>
            {notice ?? ""}
          </p>
        </div>

        <div className="flex min-w-0 flex-col gap-3 @xl:col-span-2">
          <div
            ref={plotRef}
            role="group"
            aria-roledescription="interactive chart"
            aria-label={label}
            aria-describedby={descriptionId}
            tabIndex={0}
            onKeyDown={onKeyDown}
            onFocus={(event) => {
              if (event.target === event.currentTarget && active === null && times.length > 0) {
                setActive(times.length - 1);
                announce(times.length - 1);
              }
            }}
            onBlur={() => setActive(null)}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endScrub}
            onPointerCancel={endScrub}
            onPointerLeave={endScrub}
            className={cn(
              "relative w-full touch-pan-y rounded-md focus-ring select-none",
              plotClassName,
              loading && "opacity-55 transition-opacity",
            )}
          >
            {geometry ? (
              <svg
                width={geometry.width}
                height={geometry.height}
                className="absolute inset-0 block overflow-visible"
                aria-hidden
              >
                <defs>
                  <pattern
                    id={`${uid}-hatch`}
                    width="6"
                    height="6"
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(45)"
                  >
                    <line
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="6"
                      stroke="var(--chart-hatch)"
                      strokeWidth="1.5"
                    />
                  </pattern>
                  <clipPath id={`${uid}-clip`}>
                    <rect
                      x={-6}
                      y={-6}
                      width={geometry.plotW + 12}
                      height={geometry.top + geometry.plotH + 12}
                    />
                  </clipPath>
                </defs>

                {showRegion && boundaryX > 0 ? (
                  <g>
                    <rect
                      x={0}
                      y={geometry.top}
                      width={boundaryX}
                      height={geometry.plotH}
                      fill="var(--chart-wash)"
                    />
                    <rect
                      x={0}
                      y={geometry.top}
                      width={boundaryX}
                      height={geometry.plotH}
                      fill={`url(#${uid}-hatch)`}
                    />
                  </g>
                ) : null}

                {geometry.yTicks.map((tick) => {
                  const y = Math.round(tick.position) + 0.5;
                  const isZero = mode === "percent" && Math.abs(tick.value) < 1e-12;
                  return (
                    <g key={tick.value}>
                      <line
                        x1={0}
                        x2={geometry.plotW}
                        y1={y}
                        y2={y}
                        stroke={isZero ? "var(--chart-baseline)" : "var(--chart-grid)"}
                        strokeWidth={1}
                        shapeRendering="crispEdges"
                      />
                      <text
                        x={geometry.plotW + MARGIN.gutterGap}
                        y={y}
                        dy="0.32em"
                        fill="var(--chart-axis)"
                        fontSize={11}
                        style={{ fontVariantNumeric: "tabular-nums" }}
                      >
                        {tick.label}
                      </text>
                    </g>
                  );
                })}

                {geometry.xTicks.map((tick) => (
                  <text
                    key={tick.position}
                    x={tick.position}
                    y={geometry.top + geometry.plotH + 18}
                    textAnchor="middle"
                    fill="var(--chart-axis)"
                    fontSize={11}
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    {tick.label}
                  </text>
                ))}

                {showRegion ? <RegionLabels geometry={geometry} boundaryX={boundaryX} /> : null}

                <g
                  key={animateKey}
                  clipPath={`url(#${uid}-clip)`}
                  className={reducedMotion ? undefined : "animate-chart-reveal"}
                >
                  {visible.length === 1 && mode === "level" ? (
                    <path
                      d={
                        d3area<WindowPoint>()
                          .x((point) => geometry.x(point.t))
                          .y0(geometry.top + geometry.plotH)
                          .y1((point) => geometry.y(point.y))(visible[0].points) ?? ""
                      }
                      fill={chartLineColorVar(visible[0].color)}
                      fillOpacity={0.08}
                    />
                  ) : null}
                  {[...visible].reverse().map((item) => (
                    <SeriesPath key={item.id} item={item} geometry={geometry} />
                  ))}
                  {activeTime === undefined
                    ? visible.map((item) => {
                        const point = item.points[item.points.length - 1];
                        return (
                          <circle
                            key={item.id}
                            cx={geometry.x(point.t)}
                            cy={geometry.y(point.y)}
                            r={3.5}
                            fill={chartLineColorVar(item.color)}
                            stroke="var(--surface)"
                            strokeWidth={2}
                          />
                        );
                      })
                    : null}
                </g>

                {activeTime !== undefined ? (
                  <g>
                    <line
                      x1={Math.round(geometry.x(activeTime)) + 0.5}
                      x2={Math.round(geometry.x(activeTime)) + 0.5}
                      y1={geometry.top}
                      y2={geometry.top + geometry.plotH}
                      stroke="var(--chart-crosshair)"
                      strokeWidth={1}
                      shapeRendering="crispEdges"
                    />
                    {visible.map((item) => {
                      const point = pointAt(item, activeTime);
                      if (!point) return null;
                      return (
                        <circle
                          key={item.id}
                          cx={geometry.x(point.t)}
                          cy={geometry.y(point.y)}
                          r={4}
                          fill={chartLineColorVar(item.color)}
                          stroke="var(--surface)"
                          strokeWidth={2}
                        />
                      );
                    })}
                  </g>
                ) : null}
              </svg>
            ) : null}

            {geometry && activeTime !== undefined ? (
              <ChartTooltip
                geometry={geometry}
                time={activeTime}
                series={visible}
                intraday={view.intraday}
                timeZone={timeZone}
                formatValue={formatValue}
                showStatus={showRegion}
              />
            ) : null}
          </div>

          {view.series.length >= 2 ? (
            <Legend series={view.series} hidden={hidden} onToggle={toggleSeries} />
          ) : null}
        </div>
        {caption ? (
          <div className="order-last @xl:order-none @xl:col-span-2">
            <ChartCaption>{caption}</ChartCaption>
          </div>
        ) : null}
      </div>

      <p id={descriptionId} className="sr-only">
        {summarise(visible, period, view.intraday, timeZone, formatValue, regionLiveFrom)}
      </p>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

function effectivePeriod(
  requested: PeriodKey,
  availability: readonly PeriodAvailability[],
): PeriodKey {
  const match = availability.find((option) => option.period === requested);
  if (match?.available) return requested;
  const all = availability.find((option) => option.period === "ALL" && option.available);
  if (all) return "ALL";
  const any = [...availability].reverse().find((option) => option.available);
  return any?.period ?? requested;
}

function computeGeometry(
  width: number,
  height: number,
  visible: readonly WindowSeries[],
  times: readonly number[],
  mode: PerformanceMode,
  formatValue: (value: number) => string,
  intraday: boolean,
  timeZone: string,
  liveFrom: ISODate | null | undefined,
): Geometry | null {
  if (width < 40 || height < 60 || times.length === 0) return null;
  const top = liveFrom !== undefined ? MARGIN.topWithLabels : MARGIN.top;
  const plotH = height - top - MARGIN.bottom;

  const values = visible.flatMap((item) => item.points.map((point) => point.y));
  const [lo = 0, hi = 1] = extent(values);
  let min = lo;
  let max = hi;
  if (mode === "percent") {
    min = Math.min(min, 0);
    max = Math.max(max, 0);
  }
  const range = max - min;
  const pad =
    range > 0 ? range * 0.08 : Math.max(Math.abs(max) * 0.01, mode === "percent" ? 0.01 : 1);
  const y = scaleLinear()
    .domain([min - pad, max + pad])
    .range([top + plotH, top])
    .nice(Math.max(3, Math.floor(plotH / 48)));

  const formatter =
    mode === "percent"
      ? percentTickFormatter
      : (ticks: readonly number[]) => {
          const base = levelTickFormatter(ticks);
          return formatValue === formatIndexLevel
            ? base
            : (value: number) => (Math.abs(value) >= 10_000 ? base(value) : formatValue(value));
        };
  const yTicks = valueTicks(y, plotH, formatter).filter(
    (tick) => tick.position >= top - 0.5 && tick.position <= top + plotH + 0.5,
  );
  const gutter =
    Math.ceil(Math.max(...yTicks.map((tick) => estimateTextWidth(tick.label)), 24)) +
    MARGIN.gutterGap;
  const plotW = Math.max(40, width - gutter);

  const x = scaleUtc()
    .domain([
      times[0],
      times[times.length - 1] === times[0] ? times[0] + 1 : times[times.length - 1],
    ])
    .range([0, plotW]);
  const spanDays = (times[times.length - 1] - times[0]) / 86_400_000;
  const unit = dateTickUnit(spanDays, intraday);
  const xTicks = dateTicks(x, plotW, unit, timeZone);

  return {
    width,
    height,
    plotW,
    plotH,
    top,
    x,
    y,
    yTicks,
    xTicks,
  };
}

function SeriesPath({ item, geometry }: { item: WindowSeries; geometry: Geometry }) {
  const line = d3line<WindowPoint>()
    .x((point) => geometry.x(point.t))
    .y((point) => geometry.y(point.y));
  const firstLive = item.points.findIndex((point) => !point.backtest);
  const backtestEnd = firstLive === -1 ? item.points.length : firstLive + 1;
  const backtest = item.points.slice(0, backtestEnd);
  const live = firstLive === -1 ? [] : item.points.slice(firstLive);
  const stroke = chartLineColorVar(item.color);
  const common = {
    fill: "none",
    stroke,
    strokeWidth: 2,
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
  };
  return (
    <g data-series={item.id}>
      {backtest.length > 1 ? (
        <path
          {...common}
          d={line(backtest) ?? ""}
          strokeDasharray={item.dash || "3 3"}
          strokeOpacity={item.dash ? 0.55 : 0.9}
          strokeLinecap={item.dash ? "round" : "butt"}
        />
      ) : null}
      {live.length > 1 ? (
        <path {...common} d={line(live) ?? ""} strokeDasharray={item.dash || undefined} />
      ) : null}
    </g>
  );
}

function RegionLabels({ geometry, boundaryX }: { geometry: Geometry; boundaryX: number }) {
  const y = 12;
  const style = { letterSpacing: "0.07em", fontWeight: 500 } as const;
  const backtestW = estimateTextWidth("BACKTEST", 10);
  const liveW = estimateTextWidth("LIVE", 10);
  const showBoundary = boundaryX > 0 && boundaryX < geometry.plotW;
  const backtestFits = boundaryX >= backtestW + 8;
  const liveFits = geometry.plotW - boundaryX >= liveW + 12;
  return (
    <g aria-hidden>
      {showBoundary ? (
        <line
          x1={Math.round(boundaryX) + 0.5}
          x2={Math.round(boundaryX) + 0.5}
          y1={4}
          y2={geometry.top + geometry.plotH}
          stroke="var(--chart-baseline)"
          strokeWidth={1}
          shapeRendering="crispEdges"
        />
      ) : null}
      {boundaryX > 0 && backtestFits ? (
        <text
          x={showBoundary ? boundaryX - 6 : 0}
          y={y}
          textAnchor={showBoundary ? "end" : "start"}
          fill="var(--ink-tertiary)"
          fontSize={10}
          style={style}
        >
          BACKTEST
        </text>
      ) : null}
      {showBoundary && liveFits ? (
        <text x={boundaryX + 6} y={y} fill="var(--ink-secondary)" fontSize={10} style={style}>
          LIVE
        </text>
      ) : null}
    </g>
  );
}

function StatusTag({ backtest }: { backtest: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-sm px-1.5 text-2xs font-medium",
        backtest
          ? "border border-dashed border-line-strong text-ink-secondary"
          : "bg-gain-subtle text-gain",
      )}
    >
      {backtest ? "Backtest" : "Live"}
    </span>
  );
}

function Readout({
  point,
  mode,
  formatValue,
  scrubbing,
  intraday,
  timeZone,
  period,
  showStatus,
  seriesKey,
}: {
  point: WindowPoint | null;
  mode: PerformanceMode;
  formatValue: (value: number) => string;
  scrubbing: boolean;
  intraday: boolean;
  timeZone: string;
  period: PeriodKey;
  showStatus: boolean;
  /**
   * The series the headline describes, when the chart draws several: the figure follows only the
   * first line, so it must say which one.
   */
  seriesKey?: WindowSeries;
}) {
  const when = point
    ? scrubbing
      ? intraday
        ? formatIntradayStamp(new Date(point.t), timeZone)
        : formatDate(point.date, "medium")
      : `${period === "ALL" ? "All time" : period === "YTD" ? "Year to date" : `Past ${PERIOD_PHRASE[period]}`} · to ${intraday ? formatIntradayStamp(new Date(point.t), timeZone) : formatDate(point.date, "medium")}`
    : "";
  return (
    <div className="flex min-w-0 flex-col gap-1" data-slot="chart-readout">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-2xl font-semibold tracking-tight text-ink tabular-nums">
          {point
            ? mode === "percent"
              ? formatSignedPercent(point.change)
              : formatValue(point.value)
            : "—"}
        </span>
        {point && mode === "level" ? <Delta value={point.change} size="md" /> : null}
        {seriesKey ? (
          <span className="flex min-w-0 items-center gap-1.5 text-sm text-ink-secondary">
            <LineKey item={seriesKey} />
            <span className="min-w-0 break-words">{seriesKey.label}</span>
          </span>
        ) : null}
      </div>
      <div className="flex min-h-5 flex-wrap items-center gap-2 text-xs text-ink-tertiary tabular-nums">
        <span>{when}</span>
        {scrubbing && point && showStatus ? <StatusTag backtest={point.backtest} /> : null}
      </div>
    </div>
  );
}

function LineKey({
  item,
  className,
}: {
  item: Pick<WindowSeries, "color" | "dash">;
  className?: string;
}) {
  return (
    <svg aria-hidden width="16" height="8" viewBox="0 0 16 8" className={cn("shrink-0", className)}>
      <line
        x1="1"
        x2="15"
        y1="4"
        y2="4"
        stroke={chartLineColorVar(item.color)}
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={item.dash || undefined}
      />
    </svg>
  );
}

function ChartTooltip({
  geometry,
  time,
  series,
  intraday,
  timeZone,
  formatValue,
  showStatus,
}: {
  geometry: Geometry;
  time: number;
  series: readonly WindowSeries[];
  intraday: boolean;
  timeZone: string;
  formatValue: (value: number) => string;
  showStatus: boolean;
}) {
  const x = geometry.x(time);
  const spaceRight = geometry.width - x - 12;
  const spaceLeft = x - 12;
  const placeRight = spaceRight >= Math.min(220, spaceLeft) || spaceRight >= 200;
  const maxWidth = Math.max(150, Math.min(260, (placeRight ? spaceRight : spaceLeft) - 4));
  const compact = maxWidth < 230;
  const primary = series[0] ? pointAt(series[0], time) : null;
  const stamp = intraday
    ? formatIntradayStamp(new Date(time), timeZone)
    : formatDate(new Date(time), "medium");
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute top-1 z-10 flex flex-col gap-1.5 rounded-lg border border-line bg-raised px-3 py-2 text-xs text-ink shadow-md"
      style={{
        maxWidth,
        ...(placeRight ? { left: x + 12 } : { right: geometry.width - x + 12 }),
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium whitespace-nowrap text-ink-secondary tabular-nums">
          {stamp}
        </span>
        {showStatus && primary ? <StatusTag backtest={primary.backtest} /> : null}
      </div>
      <ul className={cn("flex flex-col", compact ? "gap-1.5" : "gap-1")}>
        {series.map((item) => {
          const point = pointAt(item, time);
          return (
            <li
              key={item.id}
              className={cn(
                "grid min-w-0 items-center gap-x-2",
                compact
                  ? "grid-cols-[auto_minmax(0,1fr)]"
                  : "grid-cols-[auto_minmax(0,1fr)_auto_auto]",
              )}
            >
              <LineKey item={item} />
              <span className="min-w-0 truncate text-ink-secondary">{item.label}</span>
              <span className={cn("flex items-center gap-2", compact ? "col-start-2" : "contents")}>
                <span className="font-semibold whitespace-nowrap text-ink tabular-nums">
                  {point ? formatValue(point.value) : "—"}
                </span>
                {point ? <Delta value={point.change} size="xs" hideArrow /> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Legend({
  series,
  hidden,
  onToggle,
}: {
  series: readonly WindowSeries[];
  hidden: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  const visibleCount = series.filter((item) => !hidden.has(item.id)).length;
  return (
    <ul aria-label="Series" className="flex flex-wrap gap-x-1 gap-y-1">
      {series.map((item) => {
        const shown = !hidden.has(item.id);
        const locked = shown && visibleCount === 1;
        const last = item.points[item.points.length - 1];
        return (
          <li key={item.id}>
            <button
              type="button"
              aria-pressed={shown}
              aria-disabled={locked || undefined}
              title={locked ? "At least one series stays visible" : undefined}
              onClick={() => {
                if (!locked) onToggle(item.id);
              }}
              className={cn(
                "hit-area inline-flex h-8 max-w-full items-center gap-2 rounded-md px-2 text-sm focus-ring transition-colors duration-fast hover:bg-fill",
                !shown && "text-ink-tertiary",
                locked && "cursor-default hover:bg-transparent",
              )}
            >
              <LineKey item={item} className={cn(!shown && "opacity-30")} />
              <span className={cn("truncate", shown ? "text-ink" : "line-through decoration-1")}>
                {item.label}
              </span>
              {last ? (
                <Delta value={last.change} size="xs" className={cn(!shown && "opacity-50")} />
              ) : (
                <span className="text-xs text-ink-tertiary">No data</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ChartCaption({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-ink-tertiary">
      {children}
    </div>
  );
}

function describePoint(
  series: readonly WindowSeries[],
  t: number,
  intraday: boolean,
  timeZone: string,
  formatValue: (value: number) => string,
): string {
  const stamp = intraday
    ? formatIntradayStamp(new Date(t), timeZone)
    : formatDate(new Date(t), "medium");
  const parts = series.map((item) => {
    const point = pointAt(item, t);
    if (!point) return `${item.label}: no data`;
    const status = item.liveFrom !== undefined ? (point.backtest ? ", backtest" : ", live") : "";
    return `${item.label} ${formatValue(point.value)}, ${formatSignedPercent(point.change)} since window start${status}`;
  });
  return `${stamp}. ${parts.join(". ")}.`;
}

function summarise(
  series: readonly WindowSeries[],
  period: PeriodKey,
  intraday: boolean,
  timeZone: string,
  formatValue: (value: number) => string,
  liveFrom: ISODate | null | undefined,
): string {
  const first = series[0]?.points[0];
  const last = series[0]?.points[series[0].points.length - 1];
  if (!first || !last) return "No data in this period.";
  const stamp = (point: WindowPoint) =>
    intraday ? formatIntradayStamp(new Date(point.t), timeZone) : formatDate(point.date, "medium");
  const lines = series.map((item) => {
    const start = item.points[0];
    const end = item.points[item.points.length - 1];
    return `${item.label}: ${describeChange(end.change)}, from ${formatValue(start.value)} to ${formatValue(end.value)}.`;
  });
  const backtestNote =
    liveFrom === undefined
      ? ""
      : liveFrom === null
        ? " All values are a hypothetical backtest; the index is not published yet."
        : liveFrom > first.date
          ? ` Values before ${formatDate(liveFrom, "medium")} are a hypothetical backtest; later values are live tracking.`
          : " All values in this period are live tracking.";
  return `Line chart over ${PERIOD_PHRASE[period]}, ${stamp(first)} to ${stamp(last)}. ${lines.join(" ")}${backtestNote} Focus the chart and use the left and right arrow keys to read values; Home and End jump to the ends.`;
}
