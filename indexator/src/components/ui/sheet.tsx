"use client";

import { Dialog as DialogPrimitive } from "radix-ui";

import { cn } from "@/lib/utils/cn";

import { OverlayCloseButton } from "./dialog";
import { scrim } from "./styles";

export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;

const SIDES = {
  right:
    "inset-y-0 right-0 h-full w-full max-w-md border-l pr-safe animate-sheet-in-right data-[state=closed]:animate-sheet-out-right",
  left: "inset-y-0 left-0 h-full w-full max-w-md border-r pl-safe animate-sheet-in-left data-[state=closed]:animate-sheet-out-left",
  bottom:
    "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-2xl border-t pb-safe animate-sheet-in-bottom data-[state=closed]:animate-sheet-out-bottom",
} as const;

export interface SheetContentProps extends React.ComponentProps<typeof DialogPrimitive.Content> {
  side?: keyof typeof SIDES;
  hideClose?: boolean;
}

/**
 * A panel that slides in from an edge and keeps the page visible behind it: filters, detail
 * side-panels, long forms. Always give it a `<SheetTitle>`.
 *
 * @example
 * <Sheet>
 *   <SheetTrigger asChild><Button variant="outline" leadingIcon={<SlidersHorizontal />}>Filters</Button></SheetTrigger>
 *   <SheetContent side="right">
 *     <SheetHeader><SheetTitle>Filters</SheetTitle></SheetHeader>
 *     <SheetBody>…</SheetBody>
 *     <SheetFooter><Button fullWidth>Show results</Button></SheetFooter>
 *   </SheetContent>
 * </Sheet>
 */
export function SheetContent({
  side = "right",
  hideClose = false,
  className,
  children,
  ...props
}: SheetContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={scrim} />
      <DialogPrimitive.Content
        data-slot="sheet"
        className={cn(
          "z-modal border-line bg-raised text-ink fixed flex flex-col shadow-lg outline-none",
          SIDES[side],
          className,
        )}
        {...props}
      >
        {children}
        {hideClose ? null : (
          <DialogPrimitive.Close asChild>
            <OverlayCloseButton className="absolute top-3.5 right-3.5" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1.5 px-6 pt-6 pr-14 pb-3", className)} {...props} />;
}

export function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("heading-lg text-ink", className)} {...props} />;
}

export function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn("text-ink-secondary text-sm", className)}
      {...props}
    />
  );
}

export function SheetBody({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("min-h-0 flex-1 overflow-y-auto px-6 py-3", className)} {...props} />;
}

export function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "border-line flex flex-col-reverse gap-2 border-t px-6 py-4 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}
