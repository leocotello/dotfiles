"use client";

import { useState } from "react";
import { AlertTriangle, Check } from "lucide-react";

import { cn } from "@/lib/utils/cn";
import { formatPercent } from "@/lib/utils/format";

import { chartColorVar, chartOnColorVar, foldShares, type ShareDatum } from "./colors";
import { estimateTextWidth, formatShare } from "./format";
import { useElementSize } from "./use-element-size";

export interface AllocationBarProps extends Omit<React.ComponentProps<"div">, "children"> {
  /** Weights as fractions. In display mode they should sum to 1. */
  data: readonly ShareDatum[];
  /** Accessible name ("Company weights"). */
  label: string;
  /**
   * Builder mode: a total under 100% shows the unallocated remainder, over 100% shows the
   * overflow past a 100% marker, both in the warning colour, with a status line.
   */
  editing?: boolean;
  /** Coloured segments including "Other" (default 8). */
  maxSegments?: number;
  /** Keep the given order (builder) instead of sorting by weight. */
  keepOrder?: boolean;
  /** `tall` = 28px with labels inside segments that fit; `thin` = 8px, no labels. */
  size?: "tall" | "thin";
  showLegend?: boolean;
  formatValue?: (value: number) => string;
}

const COMPLETE_TOLERANCE = 0.00005;

/**
 * One stacked horizontal bar of shares (company weights, an exposure). Segments are separated by
 * 2px gaps; a segment prints its share inside only when the text fits. Hover or focus a legend
 * entry (or hover a segment) to highlight it.
 *
 * @example <AllocationBar label="Weights" data={rows} editing keepOrder />
 */
export function AllocationBar({
  data,
  label,
  editing = false,
  maxSegments = 8,
  keepOrder = false,
  size = "tall",
  showLegend = true,
  formatValue = (value) => formatShare(value, 1),
  className,
  ...props
}: AllocationBarProps) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [barRef, { width }] = useElementSize<HTMLDivElement>();
  const segments = foldShares(data, { max: maxSegments, keepOrder });
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const remainder = editing && total < 1 - COMPLETE_TOLERANCE ? 1 - total : 0;
  const overflow = editing && total > 1 + COMPLETE_TOLERANCE ? total - 1 : 0;
  const denominator = Math.max(1, total + remainder);
  const tall = size === "tall";
  const gapCount = segments.length + (remainder > 0 ? 1 : 0) - 1;
  const usable = Math.max(0, width - Math.max(0, gapCount) * 2);

  const placed = segments.map((segment, index) => {
    const start = segments.slice(0, index).reduce((sum, previous) => sum + previous.value, 0);
    const px = (segment.value / denominator) * usable;
    const text = formatValue(segment.value);
    return {
      ...segment,
      start,
      px,
      text,
      fits: tall && width > 0 && px >= estimateTextWidth(text, 11) + 14,
    };
  });
  const active = placed.find((segment) => segment.key === activeKey) ?? null;
  const status =
    overflow > 0
      ? `Over by ${formatPercent(overflow)}. Total ${formatPercent(total)}.`
      : remainder > 0
        ? `${formatPercent(remainder)} unallocated. Total ${formatPercent(total)}.`
        : `Fully allocated. Total ${formatPercent(total > 0 ? 1 : 0)}.`;

  return (
    <div
      data-slot="allocation-bar"
      className={cn("flex min-w-0 flex-col gap-3", className)}
      {...props}
    >
      <div className="relative pt-0">
        <div
          ref={barRef}
          role="img"
          aria-label={`${label}: ${placed.map((segment) => `${segment.label} ${segment.text}`).join(", ")}${editing ? `. ${status}` : ""}`}
          className={cn("relative flex w-full gap-[2px]", tall ? "h-7" : "h-2")}
        >
          {placed.length === 0 && remainder === 0 ? (
            <div className={cn("bg-sunken w-full", tall ? "rounded-xs" : "rounded-full")} />
          ) : null}
          {placed.map((segment, index) => {
            const isActive = segment.key === activeKey;
            const isFirst = index === 0;
            const isLast = index === placed.length - 1 && remainder === 0;
            return (
              <div
                key={segment.key}
                onPointerEnter={() => setActiveKey(segment.key)}
                onPointerLeave={() => setActiveKey(null)}
                className={cn(
                  "duration-base ease-standard flex min-w-0 items-center overflow-hidden transition-[flex-grow,opacity]",
                  tall ? "rounded-xs" : "rounded-[2px]",
                  !tall && isFirst && "rounded-l-full",
                  !tall && isLast && "rounded-r-full",
                  activeKey && !isActive && "opacity-35",
                )}
                style={{
                  flexGrow: segment.value,
                  flexBasis: 0,
                  background: chartColorVar(segment.color),
                  color: chartOnColorVar(segment.color),
                }}
              >
                {segment.fits ? (
                  <span className="px-2 text-xs font-semibold whitespace-nowrap tabular-nums">
                    {segment.text}
                  </span>
                ) : null}
              </div>
            );
          })}
          {remainder > 0 ? (
            <div
              className={cn(
                "border-warning bg-warning-subtle duration-base ease-standard flex min-w-1 items-center justify-end overflow-hidden border border-dashed transition-[flex-grow]",
                tall ? "rounded-xs" : "rounded-r-full",
              )}
              style={{ flexGrow: remainder, flexBasis: 0 }}
            >
              {tall &&
              (remainder / denominator) * usable >=
                estimateTextWidth(formatValue(remainder)) + 14 ? (
                <span className="text-warning px-2 text-xs font-semibold whitespace-nowrap tabular-nums">
                  {formatValue(remainder)}
                </span>
              ) : null}
            </div>
          ) : null}
          {overflow > 0 ? (
            <div
              aria-hidden
              className="border-warning pointer-events-none absolute inset-y-[-3px] right-0 rounded-xs border-2"
              style={{
                left: `${(1 / denominator) * 100}%`,
                background:
                  "repeating-linear-gradient(135deg, color-mix(in oklab, var(--warning) 38%, transparent) 0 2px, transparent 2px 6px)",
              }}
            />
          ) : null}
        </div>
        {active && width > 0 ? (
          <div
            aria-hidden
            className="bg-ink text-ink-inverse pointer-events-none absolute bottom-full z-10 mb-2 -translate-x-1/2 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap shadow-md"
            style={{
              left: `clamp(4rem, ${((active.start + active.value / 2) / denominator) * 100}%, calc(100% - 4rem))`,
            }}
          >
            {active.label} · <span className="tabular-nums">{active.text}</span>
          </div>
        ) : null}
      </div>

      {editing ? (
        <p
          role="status"
          className={cn(
            "flex items-center gap-1.5 text-sm tabular-nums [&_svg]:size-4 [&_svg]:shrink-0",
            overflow > 0 || remainder > 0 ? "text-warning" : "text-ink-secondary",
          )}
        >
          {overflow > 0 || remainder > 0 ? <AlertTriangle aria-hidden /> : <Check aria-hidden />}
          {status}
        </p>
      ) : null}

      {showLegend && placed.length > 0 ? (
        <ul aria-label={`${label} legend`} className="flex flex-wrap gap-x-1 gap-y-0.5">
          {placed.map((segment) => (
            <li
              key={segment.key}
              tabIndex={0}
              aria-label={`${segment.label}: ${segment.text}`}
              title={
                segment.members && segment.members.length > 1
                  ? segment.members.map((member) => member.label).join(", ")
                  : undefined
              }
              onPointerEnter={() => setActiveKey(segment.key)}
              onPointerLeave={() => setActiveKey(null)}
              onFocus={() => setActiveKey(segment.key)}
              onBlur={() => setActiveKey(null)}
              className={cn(
                "focus-ring duration-fast inline-flex h-7 max-w-full items-center gap-1.5 rounded-md px-1.5 text-xs transition-[background-color,opacity]",
                segment.key === activeKey && "bg-fill",
                activeKey && segment.key !== activeKey && "opacity-60",
              )}
            >
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-[2px]"
                style={{ background: chartColorVar(segment.color) }}
              />
              <span className="text-ink truncate">{segment.label}</span>
              <span className="text-ink-tertiary tabular-nums">{segment.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
