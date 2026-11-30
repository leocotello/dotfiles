"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils/cn";

import { fieldControlVariants } from "./input";

export interface TextareaProps extends React.ComponentProps<"textarea"> {
  /** Grow with the content instead of scrolling (between `rows` and `maxRows`). */
  autoGrow?: boolean;
  /** Upper bound for `autoGrow`, in lines. */
  maxRows?: number;
  /** Show "used / maxLength" under the field. Needs `maxLength`. */
  showCount?: boolean;
}

function mergeRefs<T>(...refs: (React.Ref<T> | undefined)[]) {
  return (node: T | null) => {
    for (const ref of refs) {
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    }
  };
}

/**
 * Multi-line text field with optional auto-grow and a character counter.
 *
 * @example <Textarea name="thesis" rows={4} autoGrow maxLength={2000} showCount />
 */
export function Textarea({
  autoGrow = false,
  maxRows = 14,
  showCount = false,
  rows = 3,
  className,
  maxLength,
  value,
  defaultValue,
  onChange,
  ref,
  "aria-describedby": describedBy,
  ...props
}: TextareaProps) {
  const innerRef = useRef<HTMLTextAreaElement>(null);
  const countId = useId();
  const [uncontrolledLength, setUncontrolledLength] = useState(String(defaultValue ?? "").length);
  const length = value === undefined ? uncontrolledLength : String(value).length;
  const hasCount = showCount && maxLength !== undefined;

  useLayoutEffect(() => {
    const node = innerRef.current;
    if (!node || !autoGrow) return;
    const style = getComputedStyle(node);
    const lineHeight = parseFloat(style.lineHeight);
    const chrome =
      parseFloat(style.paddingTop) +
      parseFloat(style.paddingBottom) +
      parseFloat(style.borderTopWidth) +
      parseFloat(style.borderBottomWidth);
    node.style.height = "auto";
    const wanted =
      node.scrollHeight + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    const max = lineHeight * maxRows + chrome;
    node.style.height = `${Math.min(wanted, max)}px`;
    node.style.overflowY = wanted > max ? "auto" : "hidden";
  }, [autoGrow, maxRows, value, uncontrolledLength]);

  const remaining = maxLength === undefined ? null : maxLength - length;

  return (
    <div data-slot="textarea" className={cn("w-full", className)}>
      <textarea
        ref={mergeRefs(innerRef, ref)}
        rows={rows}
        maxLength={maxLength}
        value={value}
        defaultValue={defaultValue}
        aria-describedby={cn(describedBy, hasCount && countId) || undefined}
        onChange={(event) => {
          if (value === undefined) setUncontrolledLength(event.target.value.length);
          onChange?.(event);
        }}
        className={cn(
          fieldControlVariants({ size: "md" }),
          "block h-auto min-h-20 resize-y py-2.5 leading-6 pointer-coarse:h-auto",
          autoGrow && "resize-none",
        )}
        {...props}
      />
      {hasCount ? (
        <p
          id={countId}
          className={cn(
            "mt-1.5 text-right text-xs tabular-nums",
            remaining !== null && remaining <= 0
              ? "text-loss"
              : remaining !== null && remaining <= Math.max(10, maxLength * 0.1)
                ? "text-warning"
                : "text-ink-tertiary",
          )}
        >
          <span aria-hidden>
            {length.toLocaleString("en-US")} / {maxLength.toLocaleString("en-US")}
          </span>
          <span className="sr-only">
            {length} of {maxLength} characters used
          </span>
        </p>
      ) : null}
    </div>
  );
}
