"use client";

import { useId } from "react";
import { Checkbox as CheckboxPrimitive } from "radix-ui";
import { Check, Minus } from "lucide-react";

import { cn } from "@/lib/utils/cn";

export interface CheckboxProps extends React.ComponentProps<typeof CheckboxPrimitive.Root> {
  /** Visible label. Without it, pass `aria-label`. */
  label?: React.ReactNode;
  /** Second line under the label. */
  description?: React.ReactNode;
}

/**
 * A checkbox, optionally with its label and description. Supports `checked="indeterminate"`.
 *
 * @example <Checkbox name="terms" label="I agree to the terms" required />
 */
export function Checkbox({ label, description, className, id, ...props }: CheckboxProps) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const box = (
    <CheckboxPrimitive.Root
      id={controlId}
      data-slot="checkbox"
      aria-describedby={description ? `${controlId}-description` : undefined}
      className={cn(
        "focus-ring hit-area peer border-line-strong bg-surface text-on-accent duration-fast grid size-5 shrink-0 place-items-center rounded-sm border shadow-xs transition-colors",
        "hover:border-ink-tertiary data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=indeterminate]:border-accent data-[state=indeterminate]:bg-accent",
        "aria-invalid:border-loss disabled:border-line disabled:bg-sunken disabled:text-ink-disabled disabled:cursor-not-allowed disabled:shadow-none",
        !label && className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="group grid place-items-center">
        <Check
          aria-hidden
          className="size-3.5 group-data-[state=indeterminate]:hidden"
          strokeWidth={3}
        />
        <Minus
          aria-hidden
          className="hidden size-3.5 group-data-[state=indeterminate]:block"
          strokeWidth={3}
        />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
  if (!label) return box;
  return (
    <div className={cn("flex items-start gap-3", className)}>
      <span className="flex h-6 items-center">{box}</span>
      <div className="flex min-w-0 flex-col">
        <label htmlFor={controlId} className="text-ink peer-disabled:text-ink-disabled text-base">
          {label}
        </label>
        {description ? (
          <p id={`${controlId}-description`} className="text-ink-tertiary text-sm">
            {description}
          </p>
        ) : null}
      </div>
    </div>
  );
}
