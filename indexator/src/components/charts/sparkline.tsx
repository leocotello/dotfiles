import { downsample } from "@/lib/engine";
import type { ValuePoint } from "@/lib/engine/types";
import { cn } from "@/lib/utils/cn";
import { trendOf } from "@/lib/utils/format";

import { chartColorVar, type ChartColor } from "./colors";
import { describeChange } from "./format";

export type SparklineTone = "auto" | "gain" | "loss" | "neutral";

export interface SparklineProps extends Omit<
  React.ComponentProps<"svg">,
  "values" | "children" | "color"
> {
  /** The series, oldest first: plain values or dated points (e.g. `index_stats.sparkline`). */
  values: readonly number[] | readonly ValuePoint[];
  /** Intrinsic size; the SVG keeps this aspect ratio and scales to its CSS width. */
  width?: number;
  height?: number;
  /** `auto` = gain/loss/neutral from first → last value (as the displayed %, 2 decimals). */
  tone?: SparklineTone;
  /** A palette colour instead of the gain/loss tone (for a non-return series). */
  color?: ChartColor;
  /** Soft area under the line. */
  area?: boolean;
  /** Dot on the last value. */
  endDot?: boolean;
  /** Completes the accessible name: "Up 12.4% over **1 year**". */
  periodLabel?: string;
  /** Replaces the generated accessible name entirely. */
  label?: string;
  /** Hide from assistive tech when the same change is printed next to it. */
  decorative?: boolean;
}

const TONE_VAR: Record<Exclude<SparklineTone, "auto">, string> = {
  gain: "var(--gain)",
  loss: "var(--loss)",
  neutral: "var(--ink-tertiary)",
};

/**
 * A tiny trend line for cards and table rows. Pure SVG, no client JavaScript; safe in server
 * components. Handles empty, single-point and flat series without dividing by zero.
 *
 * @example <Sparkline values={stats.sparkline} periodLabel="1 year" className="w-24" />
 */
export function Sparkline({
  values,
  width = 96,
  height = 32,
  tone = "auto",
  color,
  area = true,
  endDot = true,
  periodLabel,
  label,
  decorative = false,
  className,
  ...props
}: SparklineProps) {
  const raw = values.map((value) => (typeof value === "number" ? value : value.value));
  const data = downsample(raw, Math.max(2, Math.round(width * 1.5)));
  const first = data[0];
  const last = data[data.length - 1];
  const change = data.length >= 2 && first > 0 ? last / first - 1 : null;
  const trend = trendOf(change);
  const resolvedTone =
    tone === "auto" ? (trend === "up" ? "gain" : trend === "down" ? "loss" : "neutral") : tone;
  const stroke = color ? chartColorVar(color) : TONE_VAR[resolvedTone];

  const accessibleName =
    label ??
    (data.length < 2
      ? "Not enough history for a trend"
      : `${describeChange(change)}${periodLabel ? ` over ${periodLabel}` : ""}`);

  // Insets keep the 1.5px stroke and the end dot (r = 2.5 + 1.5 ring) inside the viewBox.
  const padX = endDot ? 4 : 1;
  const padY = endDot ? 4 : 1.5;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const min = data.length ? Math.min(...data) : 0;
  const max = data.length ? Math.max(...data) : 0;
  const range = max - min;
  const x = (i: number) => padX + (data.length > 1 ? (i / (data.length - 1)) * innerW : innerW);
  const y = (value: number) =>
    range > 0 ? padY + (1 - (value - min) / range) * innerH : height / 2;

  let line = "";
  if (data.length === 1) line = `M${padX},${height / 2}H${width - padX}`;
  else
    data.forEach(
      (value, i) => (line += `${i === 0 ? "M" : "L"}${x(i).toFixed(2)},${y(value).toFixed(2)}`),
    );
  const areaPath =
    area && data.length > 1 && range > 0
      ? `${line}L${x(data.length - 1).toFixed(2)},${height}L${padX},${height}Z`
      : null;

  return (
    <svg
      data-slot="sparkline"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : accessibleName}
      className={cn("block h-auto max-w-full overflow-visible", className)}
      style={{ aspectRatio: `${width} / ${height}` }}
      {...props}
    >
      {decorative ? null : <title>{accessibleName}</title>}
      {data.length === 0 ? (
        <line
          x1={padX}
          x2={width - padX}
          y1={height / 2}
          y2={height / 2}
          stroke="var(--chart-grid)"
          strokeWidth={1.5}
          strokeLinecap="round"
        />
      ) : (
        <>
          {areaPath ? <path d={areaPath} fill={stroke} fillOpacity={0.1} stroke="none" /> : null}
          <path
            d={line}
            fill="none"
            stroke={stroke}
            strokeWidth={1.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          {endDot ? (
            <circle
              cx={data.length > 1 ? x(data.length - 1) : width - padX}
              cy={y(last)}
              r={2.5}
              fill={stroke}
              stroke="var(--surface)"
              strokeWidth={1.5}
            />
          ) : null}
        </>
      )}
    </svg>
  );
}
