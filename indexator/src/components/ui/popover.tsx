"use client";

import { Popover as PopoverPrimitive } from "radix-ui";

import { cn } from "@/lib/utils/cn";

import { floatingSurface } from "./styles";

/**
 * A small floating panel opened by a click — explanations with links, compact pickers.
 * (Hover-only hints are `Tooltip`; lists of actions are `DropdownMenu`.)
 *
 * @example
 * <Popover>
 *   <PopoverTrigger asChild><Button variant="ghost" size="sm">How is this calculated?</Button></PopoverTrigger>
 *   <PopoverContent>…</PopoverContent>
 * </Popover>
 */
export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;

export function PopoverContent({
  className,
  align = "center",
  sideOffset = 8,
  collisionPadding = 12,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover"
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(floatingSurface, "w-72 max-w-[calc(100vw-1.5rem)] p-4 text-sm", className)}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}
