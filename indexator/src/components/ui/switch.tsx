"use client";

import { useId } from "react";
import { Switch as SwitchPrimitive } from "radix-ui";

import { cn } from "@/lib/utils/cn";

export interface SwitchProps extends React.ComponentProps<typeof SwitchPrimitive.Root> {
  /** Visible label. Without it, pass `aria-label`. */
  label?: React.ReactNode;
  /** Second line under the label. */
  description?: React.ReactNode;
  /** Put the switch after the text (settings rows) instead of before it. */
  trailing?: boolean;
}

/**
 * An on/off setting that takes effect immediately. For a choice submitted with a form use `Checkbox`.
 *
 * @example <Switch label="Public index" description="Anyone can find and follow it." trailing checked={isPublic} onCheckedChange={setPublic} />
 */
export function Switch({
  label,
  description,
  trailing = false,
  className,
  id,
  ...props
}: SwitchProps) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const control = (
    <SwitchPrimitive.Root
      id={controlId}
      data-slot="switch"
      aria-describedby={description ? `${controlId}-description` : undefined}
      className={cn(
        "focus-ring hit-area peer bg-line-strong duration-base inline-flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors",
        "data-[state=checked]:bg-accent disabled:cursor-not-allowed disabled:opacity-50",
        !label && className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="duration-base block size-5 rounded-full bg-white shadow-sm transition-transform ease-out data-[state=checked]:translate-x-4" />
    </SwitchPrimitive.Root>
  );
  if (!label) return control;
  return (
    <div
      className={cn(
        "flex items-start gap-3",
        trailing && "flex-row-reverse justify-between",
        className,
      )}
    >
      <span className="flex h-6 items-center">{control}</span>
      <div className="flex min-w-0 flex-col">
        <label htmlFor={controlId} className="text-ink text-base">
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
