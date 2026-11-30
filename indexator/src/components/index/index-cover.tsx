import { createElement } from "react";

import { getIndexIcon } from "@/lib/domain/icon-registry";
import type { IndexColor } from "@/lib/domain/colors";
import { cn } from "@/lib/utils/cn";

const SIZES = {
  sm: "size-8 rounded-md [&_svg]:size-4",
  md: "size-11 rounded-lg [&_svg]:size-5",
  lg: "size-14 rounded-xl [&_svg]:size-7",
  xl: "size-20 rounded-2xl [&_svg]:size-10",
} as const;

export type IndexCoverSize = keyof typeof SIZES;

export interface IndexCoverProps extends Omit<React.ComponentProps<"span">, "children" | "color"> {
  /** An `IndexIconName`; unknown names fall back to the default icon. */
  icon: string;
  color: IndexColor;
  size?: IndexCoverSize;
  /** Accessible name; by default the cover is decorative (the index name is printed next to it). */
  label?: string;
}

/**
 * An index's icon on its colour tile. Sets `data-index-color`, so descendants and siblings
 * inside it can use `bg-ix` / `text-ix-ink` as well.
 */
export function IndexCover({
  icon,
  color,
  size = "md",
  label,
  className,
  ...props
}: IndexCoverProps) {
  return (
    <span
      data-slot="index-cover"
      data-index-color={color}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(
        "inline-grid shrink-0 place-items-center bg-ix text-ix-on",
        SIZES[size],
        className,
      )}
      {...props}
    >
      {createElement(getIndexIcon(icon), { "aria-hidden": true, strokeWidth: 1.75 })}
    </span>
  );
}
