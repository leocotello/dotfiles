"use client";

import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";

import { cn } from "@/lib/utils/cn";

import { buttonVariants } from "./button";
import { scrim } from "./styles";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

const WIDTHS = { sm: "sm:max-w-sm", md: "sm:max-w-lg", lg: "sm:max-w-2xl" } as const;

/** The round close button used by dialogs, sheets and drawers. */
export function OverlayCloseButton({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label="Close"
      className={cn(
        buttonVariants({ variant: "ghost", size: "sm" }),
        "text-ink-secondary w-8 rounded-full px-0",
        className,
      )}
      {...props}
    >
      <X aria-hidden />
    </button>
  );
}

export interface DialogContentProps extends React.ComponentProps<typeof DialogPrimitive.Content> {
  size?: keyof typeof WIDTHS;
  /** Hide the close button (the dialog must then offer its own way out). */
  hideClose?: boolean;
}

/**
 * A centred modal. Always give it a `<DialogTitle>` (visually hidden if need be).
 * On phones prefer `ResponsiveDialog`, which becomes a bottom sheet.
 *
 * @example
 * <Dialog>
 *   <DialogTrigger asChild><Button variant="outline">Rename</Button></DialogTrigger>
 *   <DialogContent>
 *     <DialogHeader><DialogTitle>Rename collection</DialogTitle></DialogHeader>
 *     <DialogBody>…</DialogBody>
 *     <DialogFooter><DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose><Button>Save</Button></DialogFooter>
 *   </DialogContent>
 * </Dialog>
 */
export function DialogContent({
  size = "md",
  hideClose = false,
  className,
  children,
  ...props
}: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={scrim} />
      <div className="z-modal pointer-events-none fixed inset-0 grid place-items-center overflow-y-auto p-4 sm:p-6">
        <DialogPrimitive.Content
          data-slot="dialog"
          className={cn(
            "border-line bg-raised text-ink pointer-events-auto relative flex max-h-[calc(100dvh-2rem)] w-full flex-col rounded-2xl border shadow-lg outline-none",
            "animate-pop-in data-[state=closed]:animate-pop-out",
            WIDTHS[size],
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
      </div>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1.5 px-6 pt-6 pr-14 pb-2", className)} {...props} />;
}

export function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("heading-lg text-ink", className)} {...props} />;
}

export function DialogDescription({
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

/** The scrolling middle of a dialog. */
export function DialogBody({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("min-h-0 flex-1 overflow-y-auto px-6 py-4", className)} {...props} />;
}

/** Actions, right aligned; stacked full-width on phones with the primary action on top. */
export function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 px-6 pt-2 pb-6 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}
