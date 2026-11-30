"use client";

import { useRef } from "react";

import { segmentedItem, segmentedTrack } from "@/components/ui/segmented-control";
import { Tooltip } from "@/components/ui/tooltip";
import type { PeriodKey } from "@/lib/engine/types";
import { cn } from "@/lib/utils/cn";

import type { PeriodAvailability } from "./performance-model";

const PERIOD_NAME: Record<PeriodKey, string> = {
  "1D": "1 day",
  "1W": "1 week",
  "1M": "1 month",
  "3M": "3 months",
  "6M": "6 months",
  YTD: "Year to date",
  "1Y": "1 year",
  "5Y": "5 years",
  ALL: "All time",
};

export interface PeriodControlProps {
  options: readonly PeriodAvailability[];
  value: PeriodKey;
  onValueChange: (period: PeriodKey) => void;
  /** Called when an unavailable period is pressed (touch has no tooltip), with its reason. */
  onUnavailable?: (option: PeriodAvailability) => void;
  fullWidth?: boolean;
  className?: string;
  describedBy?: string;
}

/**
 * The 1D · 1W · … · ALL switch. A radio group with roving focus like `SegmentedControl`, except
 * that periods without data stay visible, explain themselves on hover/focus (tooltip) and on tap
 * (`onUnavailable`), and cannot be selected.
 */
export function PeriodControl({
  options,
  value,
  onValueChange,
  onUnavailable,
  fullWidth = false,
  className,
  describedBy,
}: PeriodControlProps) {
  const refs = useRef<Map<PeriodKey, HTMLButtonElement>>(new Map());
  const enabled = options.filter((option) => option.available).map((option) => option.period);

  const move = (from: PeriodKey, delta: number) => {
    if (enabled.length === 0) return;
    const index = enabled.indexOf(from);
    const next =
      delta === Infinity
        ? enabled[enabled.length - 1]
        : delta === -Infinity
          ? enabled[0]
          : enabled[(Math.max(index, 0) + delta + enabled.length) % enabled.length];
    onValueChange(next);
    refs.current.get(next)?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent, period: PeriodKey) => {
    const delta =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : event.key === "Home"
            ? -Infinity
            : event.key === "End"
              ? Infinity
              : 0;
    if (delta === 0) return;
    event.preventDefault();
    move(period, delta);
  };

  return (
    <div
      role="radiogroup"
      aria-label="Chart period"
      aria-describedby={describedBy}
      data-slot="period-control"
      className={cn(segmentedTrack({ fullWidth }), className)}
    >
      {options.map((option) => {
        const checked = option.period === value;
        const button = (
          <button
            key={option.period}
            ref={(node) => {
              if (node) refs.current.set(option.period, node);
              else refs.current.delete(option.period);
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-disabled={!option.available || undefined}
            aria-label={PERIOD_NAME[option.period]}
            data-state={checked ? "checked" : "unchecked"}
            tabIndex={checked ? 0 : -1}
            onClick={() => {
              if (option.available) onValueChange(option.period);
              else onUnavailable?.(option);
            }}
            onKeyDown={(event) => onKeyDown(event, option.period)}
            className={cn(
              segmentedItem({ size: "sm", fullWidth }),
              "tabular-nums",
              !option.available &&
                "text-ink-disabled hover:text-ink-disabled cursor-not-allowed [&:not(:disabled)]:cursor-not-allowed",
            )}
          >
            {option.period}
          </button>
        );
        return option.available ? (
          button
        ) : (
          <Tooltip key={option.period} content={option.reason}>
            {button}
          </Tooltip>
        );
      })}
    </div>
  );
}
