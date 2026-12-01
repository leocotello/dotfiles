"use client";

import { useState } from "react";
import { arc as d3arc, pie as d3pie, type PieArcDatum } from "d3-shape";

import { cn } from "@/lib/utils/cn";

import { chartColorVar, foldShares, type ResolvedShare, type ShareDatum } from "./colors";
import { formatShare, roundSharesToTotal } from "./format";

export interface DonutChartProps extends Omit<React.ComponentProps<"div">, "children"> {
  /** Slices as fractions of the whole. At most `maxSlices` are drawn; the rest fold into "Other". */
  data: readonly ShareDatum[];
  /** Accessible name and table caption ("Sector allocation"). */
  label: string;
  /** Centre text when nothing is highlighted. Defaults to the number of slices. */
  centerValue?: React.ReactNode;
  /** Line under the centre value ("sectors"). */
  centerLabel?: string;
  /** Up to 8 coloured slices plus "Other" (default 8 including "Other"). */
  maxSlices?: number;
  /** Keep the given order instead of sorting by size. */
  keepOrder?: boolean;
  formatValue?: (value: number) => string;
  /** Diameter in px. */
  size?: number;
}

const THICKNESS_RATIO = 0.13;

/**
 * Part-to-whole at a glance: a thin ring with a paired legend list. Hovering a slice or hovering /
 * focusing its legend row highlights both, and the centre shows that slice. A visually hidden
 * table carries every value for screen readers.
 *
 * @example <DonutChart label="Sector allocation" centerLabel="sectors" data={sectorWeights} />
 */
export function DonutChart({
  data,
  label,
  centerValue,
  centerLabel,
  maxSlices = 8,
  keepOrder = false,
  formatValue: customFormat,
  size = 168,
  className,
  ...props
}: DonutChartProps) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const slices = foldShares(data, { max: maxSlices, keepOrder });
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const formatValue = customFormat ?? ((value: number) => formatShare(value, 1));
  const rows = slices.flatMap((slice) =>
    slice.members && slice.members.length > 0 ? slice.members : [slice],
  );
  // With the default one-decimal format, the legend and the table rows add up to the Total row.
  const sliceShown = displayShares(slices, !customFormat);
  const rowShown = displayShares(rows, !customFormat);
  const sliceValue = (slice: ShareDatum) => formatValue(sliceShown.get(slice.key) ?? slice.value);
  const rowValue = (row: ShareDatum) => formatValue(rowShown.get(row.key) ?? row.value);
  const outer = size / 2;
  const thickness = Math.max(12, Math.round(size * THICKNESS_RATIO));
  const inner = outer - thickness;

  const arcs = d3pie<ResolvedShare>()
    .value((slice) => slice.value)
    .sort(null)
    .padAngle(slices.length > 1 ? 2 / (outer - thickness / 2) : 0)(slices);
  const shape = d3arc<PieArcDatum<ResolvedShare>>().cornerRadius(1.5);
  const active = slices.find((slice) => slice.key === activeKey) ?? null;

  return (
    <div
      data-slot="donut-chart"
      className={cn("flex flex-wrap items-center gap-x-8 gap-y-6", className)}
      {...props}
    >
      <div className="relative mx-auto shrink-0 sm:mx-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`${-outer} ${-outer} ${size} ${size}`} aria-hidden>
          {slices.length === 0 ? (
            <circle
              r={outer - thickness / 2}
              fill="none"
              stroke="var(--chart-grid)"
              strokeWidth={thickness}
            />
          ) : (
            arcs.map((datum) => {
              const isActive = datum.data.key === activeKey;
              return (
                <path
                  key={datum.data.key}
                  d={
                    shape
                      .innerRadius(isActive ? inner - 2 : inner)
                      .outerRadius(isActive ? outer : outer - 2)(datum) ?? ""
                  }
                  fill={chartColorVar(datum.data.color)}
                  opacity={activeKey && !isActive ? 0.28 : 1}
                  className="transition-opacity duration-fast"
                  onPointerEnter={() => setActiveKey(datum.data.key)}
                  onPointerLeave={() => setActiveKey(null)}
                />
              );
            })
          )}
        </svg>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center"
          style={{ padding: thickness + 8 }}
        >
          {active ? (
            <>
              <span className="text-xl font-semibold text-ink tabular-nums">
                {sliceValue(active)}
              </span>
              <span className="line-clamp-2 max-w-full text-xs break-words text-ink-secondary">
                {active.label}
              </span>
            </>
          ) : (
            <>
              <span className="text-xl font-semibold text-ink tabular-nums">
                {centerValue ?? (slices.length === 0 ? "—" : String(countMembers(slices)))}
              </span>
              {centerLabel ? (
                <span className="text-xs text-ink-secondary">{centerLabel}</span>
              ) : null}
            </>
          )}
        </div>
      </div>

      <ul className="flex min-w-[min(100%,13rem)] flex-1 flex-col" aria-label={`${label} legend`}>
        {slices.map((slice) => {
          const isActive = slice.key === activeKey;
          const members = slice.members && slice.members.length > 1 ? slice.members : null;
          return (
            <li
              key={slice.key}
              tabIndex={0}
              aria-label={`${slice.label}${members ? ` (${members.length})` : ""}: ${sliceValue(slice)}`}
              title={members ? members.map((member) => member.label).join(", ") : undefined}
              onPointerEnter={() => setActiveKey(slice.key)}
              onPointerLeave={() => setActiveKey(null)}
              onFocus={() => setActiveKey(slice.key)}
              onBlur={() => setActiveKey(null)}
              className={cn(
                "flex min-h-8 items-center gap-2.5 rounded-md px-2 text-sm focus-ring transition-[background-color,opacity] duration-fast pointer-coarse:min-h-10",
                isActive && "bg-fill",
                activeKey && !isActive && "opacity-60",
              )}
            >
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-[3px]"
                style={{ background: chartColorVar(slice.color) }}
              />
              <span className="min-w-0 flex-1 truncate text-ink">
                {slice.label}
                {members ? <span className="text-ink-tertiary"> · {members.length}</span> : null}
              </span>
              <span className="text-ink-secondary tabular-nums">{sliceValue(slice)}</span>
            </li>
          );
        })}
      </ul>

      <table className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Share</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              <td>{rowValue(row)}</td>
            </tr>
          ))}
          {total > 0 ? (
            <tr>
              <th scope="row">Total</th>
              <td>{formatValue(total)}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

function displayShares(items: readonly ShareDatum[], round: boolean): Map<string, number> {
  if (!round) return new Map();
  const rounded = roundSharesToTotal(items.map((item) => item.value));
  return new Map(items.map((item, index) => [item.key, rounded[index]]));
}

function countMembers(slices: readonly ResolvedShare[]): number {
  return slices.reduce((count, slice) => count + (slice.members?.length ?? 1), 0);
}
