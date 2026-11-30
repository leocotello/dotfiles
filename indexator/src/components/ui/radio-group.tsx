"use client";

import { useId } from "react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";

import { cn } from "@/lib/utils/cn";

export interface RadioOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  description?: React.ReactNode;
  /** Card variant only: an icon shown before the label. */
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface RadioGroupProps<T extends string = string> extends Omit<
  React.ComponentProps<typeof RadioGroupPrimitive.Root>,
  "value" | "defaultValue" | "onValueChange" | "children"
> {
  options: readonly RadioOption<T>[];
  value?: T;
  defaultValue?: T;
  onValueChange?: (value: T) => void;
  /**
   * `list` — classic radio rows. `card` — each option is a bordered tile with a description;
   * use it for a few weighty choices (weighting method, visibility).
   */
  variant?: "list" | "card";
}

const dot =
  "focus-ring hit-area grid size-5 shrink-0 place-items-center rounded-full border border-line-strong bg-surface shadow-xs transition-colors duration-fast hover:border-ink-tertiary data-[state=checked]:border-accent data-[state=checked]:bg-accent disabled:cursor-not-allowed disabled:border-line disabled:bg-sunken disabled:shadow-none";

/**
 * One choice out of a few. Give the group a name with `aria-label` or `aria-labelledby`.
 *
 * @example
 * <RadioGroup aria-label="Weighting" variant="card" value={method} onValueChange={setMethod}
 *   options={[{ value: "equal", label: "Equal weight", description: "Every company gets the same share." }, …]} />
 */
export function RadioGroup<T extends string = string>({
  options,
  value,
  defaultValue,
  onValueChange,
  variant = "list",
  className,
  ...props
}: RadioGroupProps<T>) {
  const groupId = useId();
  return (
    <RadioGroupPrimitive.Root
      data-slot="radio-group"
      value={value}
      defaultValue={defaultValue}
      onValueChange={onValueChange as ((value: string) => void) | undefined}
      className={cn(
        variant === "card"
          ? "grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]"
          : "flex flex-col gap-3",
        className,
      )}
      {...props}
    >
      {options.map((option) => {
        const id = `${groupId}-${option.value}`;
        const item = (
          <RadioGroupPrimitive.Item
            id={id}
            value={option.value}
            disabled={option.disabled}
            aria-describedby={option.description ? `${id}-description` : undefined}
            className={cn(dot, "peer")}
          >
            <RadioGroupPrimitive.Indicator className="bg-on-accent block size-2 rounded-full" />
          </RadioGroupPrimitive.Item>
        );
        if (variant === "card") {
          return (
            <label
              key={option.value}
              htmlFor={id}
              className={cn(
                "border-line bg-surface duration-fast flex items-start gap-3 rounded-xl border p-4 shadow-xs transition-[border-color,background-color]",
                "hover:border-line-strong has-[[data-state=checked]]:border-accent has-[[data-state=checked]]:bg-accent-subtle",
                option.disabled && "cursor-not-allowed opacity-60",
              )}
            >
              <span className="flex h-6 items-center">{item}</span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-ink [&_svg]:text-ink-secondary flex items-center gap-2 font-medium [&_svg]:size-4">
                  {option.icon}
                  {option.label}
                </span>
                {option.description ? (
                  <span id={`${id}-description`} className="text-ink-secondary text-sm">
                    {option.description}
                  </span>
                ) : null}
              </span>
            </label>
          );
        }
        return (
          <div key={option.value} className="flex items-start gap-3">
            <span className="flex h-6 items-center">{item}</span>
            <div className="flex min-w-0 flex-col">
              <label htmlFor={id} className="text-ink peer-disabled:text-ink-disabled text-base">
                {option.label}
              </label>
              {option.description ? (
                <p id={`${id}-description`} className="text-ink-tertiary text-sm">
                  {option.description}
                </p>
              ) : null}
            </div>
          </div>
        );
      })}
    </RadioGroupPrimitive.Root>
  );
}
