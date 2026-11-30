"use client";

import { Slider as SliderPrimitive } from "radix-ui";

import { cn } from "@/lib/utils/cn";

export interface SliderProps extends Omit<
  React.ComponentProps<typeof SliderPrimitive.Root>,
  "value" | "defaultValue" | "onValueChange" | "onValueCommit"
> {
  value?: number;
  defaultValue?: number;
  onValueChange?: (value: number) => void;
  /** Fires once when the user lets go (use it for expensive updates). */
  onValueCommit?: (value: number) => void;
  /** Names the thumb for assistive tech when there is no `<Field>` label. */
  "aria-label"?: string;
  /** How the current value is read out, e.g. `(v) => `${v}%``. */
  formatValue?: (value: number) => string;
}

/**
 * A single-value slider (e.g. a constituent's weight). Arrow keys step, Page Up/Down jump,
 * Home/End go to the limits.
 *
 * @example <Slider aria-label="Weight of Apple" min={0} max={100} step={0.5} value={w} onValueChange={setW} formatValue={(v) => `${v}%`} />
 */
export function Slider({
  value,
  defaultValue,
  onValueChange,
  onValueCommit,
  formatValue,
  className,
  id,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  ...props
}: SliderProps) {
  const current = value ?? defaultValue;
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      value={value === undefined ? undefined : [value]}
      defaultValue={defaultValue === undefined ? undefined : [defaultValue]}
      onValueChange={onValueChange ? ([next]) => onValueChange(next) : undefined}
      onValueCommit={onValueCommit ? ([next]) => onValueCommit(next) : undefined}
      className={cn(
        "relative flex h-5 w-full touch-none items-center select-none data-[disabled]:opacity-50",
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track className="bg-fill-hover relative h-1.5 grow overflow-hidden rounded-full">
        <SliderPrimitive.Range className="bg-accent absolute h-full rounded-full" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        id={id}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-valuetext={formatValue && current !== undefined ? formatValue(current) : undefined}
        className="focus-ring hit-area border-line-strong duration-fast hover:border-accent block size-5 rounded-full border bg-white shadow-sm transition-[border-color,box-shadow] data-[disabled]:pointer-events-none"
      />
    </SliderPrimitive.Root>
  );
}
