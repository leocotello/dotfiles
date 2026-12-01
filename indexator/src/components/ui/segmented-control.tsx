"use client";

import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { cva } from "class-variance-authority";

import { cn } from "@/lib/utils/cn";

/** Track and segment looks, shared with `Tabs variant="segmented"` and `LinkTabs`. */
export const segmentedTrack = cva("inline-flex items-center rounded-lg bg-sunken p-0.5", {
  variants: { fullWidth: { true: "flex w-full", false: "" } },
  defaultVariants: { fullWidth: false },
});

export const segmentedItem = cva(
  [
    "focus-ring hit-area inline-flex flex-1 items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap text-ink-secondary select-none",
    "transition-[background-color,color,box-shadow] duration-fast hover:text-ink",
    "data-[state=checked]:bg-raised data-[state=checked]:text-ink data-[state=checked]:shadow-xs",
    "data-[state=active]:bg-raised data-[state=active]:text-ink data-[state=active]:shadow-xs",
    "aria-[current=page]:bg-raised aria-[current=page]:text-ink aria-[current=page]:shadow-xs",
    "disabled:pointer-events-none disabled:text-ink-disabled [&_svg]:size-4 [&_svg]:shrink-0",
  ],
  {
    variants: {
      size: {
        sm: "h-7 min-w-9 px-2.5 text-xs pointer-coarse:h-11 pointer-coarse:min-w-11",
        md: "h-9 min-w-10 px-3 text-sm pointer-coarse:h-11 pointer-coarse:min-w-11",
      },
      /** Segments share the track's width equally and may get narrower than their usual minimum. */
      fullWidth: { true: "min-w-0 px-1 pointer-coarse:min-w-0", false: "" },
    },
    defaultVariants: { size: "md", fullWidth: false },
  },
);

export interface SegmentedOption<T extends string = string> {
  value: T;
  /** Visible content. For an icon-only segment pass the icon here and set `ariaLabel`. */
  label: React.ReactNode;
  ariaLabel?: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string = string> extends Omit<
  React.ComponentProps<typeof RadioGroupPrimitive.Root>,
  "value" | "defaultValue" | "onValueChange" | "children" | "orientation"
> {
  options: readonly SegmentedOption<T>[];
  value?: T;
  defaultValue?: T;
  onValueChange?: (value: T) => void;
  size?: "sm" | "md";
  fullWidth?: boolean;
  /** Names the group for assistive tech ("Period", "Return type"). */
  "aria-label": string;
}

/**
 * A compact one-of-many switch for views of the same data: period (1D · 1W · 1M…), return type
 * (Total · Price), chart mode. Arrow keys move the selection (roving focus).
 *
 * @example
 * <SegmentedControl aria-label="Period" value={period} onValueChange={setPeriod}
 *   options={PERIODS.map((p) => ({ value: p.id, label: p.label }))} />
 */
export function SegmentedControl<T extends string = string>({
  options,
  value,
  defaultValue,
  onValueChange,
  size = "md",
  fullWidth = false,
  className,
  ...props
}: SegmentedControlProps<T>) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="segmented-control"
      orientation="horizontal"
      value={value}
      defaultValue={defaultValue}
      onValueChange={onValueChange as ((value: string) => void) | undefined}
      className={cn(segmentedTrack({ fullWidth }), className)}
      {...props}
    >
      {options.map((option) => (
        <RadioGroupPrimitive.Item
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          aria-label={option.ariaLabel}
          className={cn(segmentedItem({ size, fullWidth }))}
        >
          {option.label}
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  );
}
