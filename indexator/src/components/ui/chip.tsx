"use client";

import { Slot } from "radix-ui";
import { X } from "lucide-react";

import { cn } from "@/lib/utils/cn";

const chipBase =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border text-sm font-medium whitespace-nowrap select-none [&_svg]:size-3.5 [&_svg]:shrink-0";

export interface ChipProps extends React.ComponentProps<"span"> {
  /** Small icon before the text. */
  icon?: React.ReactNode;
  /** Makes the chip removable: renders a "Remove …" button after the text. */
  onRemove?: () => void;
  /** Accessible name of the remove button. Defaults to "Remove" + the chip's text when that is a string. */
  removeLabel?: string;
}

/**
 * A compact value: a tag, a selected company, an applied filter. Removable when `onRemove` is set.
 *
 * @example <Chip onRemove={() => removeTag(tag)}>{tag}</Chip>
 */
export function Chip({ icon, onRemove, removeLabel, className, children, ...props }: ChipProps) {
  const label = removeLabel ?? (typeof children === "string" ? `Remove ${children}` : "Remove");
  return (
    <span
      data-slot="chip"
      className={cn(
        chipBase,
        "border-line bg-surface text-ink",
        onRemove ? "pr-1 pl-3" : "px-3",
        className,
      )}
      {...props}
    >
      {icon}
      {children}
      {onRemove ? (
        <button
          type="button"
          aria-label={label}
          onClick={onRemove}
          className="hit-area grid size-6 place-items-center rounded-full text-ink-tertiary focus-ring transition-colors duration-fast hover:bg-fill hover:text-ink"
        >
          <X aria-hidden />
        </button>
      ) : null}
    </span>
  );
}

export interface FilterChipProps extends Omit<React.ComponentProps<"button">, "onChange"> {
  /** Whether the filter is on. */
  pressed?: boolean;
  onPressedChange?: (pressed: boolean) => void;
  icon?: React.ReactNode;
  /** A result count shown after the label. */
  count?: number;
  /**
   * Render the child (a `<Link>`) instead of a button, for filters that live in the URL. The
   * selected state is then exposed with `aria-current` instead of `aria-pressed`.
   */
  asChild?: boolean;
}

/**
 * A toggleable filter: category pills on Explore, sector filters, quick sorts.
 * Lay several out in a `HorizontalScroller` on phones.
 *
 * @example <FilterChip pressed={onlyFollowed} onPressedChange={setOnlyFollowed}>Following</FilterChip>
 * @example <FilterChip asChild pressed={category === "technology"}><Link href="/explore/technology">Technology</Link></FilterChip>
 */
export function FilterChip({
  pressed = false,
  onPressedChange,
  icon,
  count,
  asChild = false,
  className,
  children,
  onClick,
  ...props
}: FilterChipProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="filter-chip"
      data-pressed={pressed || undefined}
      {...(asChild
        ? { "aria-current": pressed ? ("true" as const) : undefined }
        : { type: "button" as const, "aria-pressed": pressed })}
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (!event.defaultPrevented) onPressedChange?.(!pressed);
      }}
      className={cn(
        chipBase,
        "hit-area px-3.5 focus-ring transition-[background-color,border-color,color] duration-fast pointer-coarse:h-11",
        "border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink",
        "data-[pressed]:border-ink data-[pressed]:bg-ink data-[pressed]:text-ink-inverse",
        "disabled:pointer-events-none disabled:text-ink-disabled",
        className,
      )}
      {...props}
    >
      {icon}
      <Slot.Slottable>{children}</Slot.Slottable>
      {count !== undefined ? (
        <span className="text-xs font-normal tabular-nums opacity-70">
          {count.toLocaleString("en-US")}
        </span>
      ) : null}
    </Comp>
  );
}
