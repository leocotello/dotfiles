"use client";

import { createContext, use, useSyncExternalStore } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Drawer } from "vaul";

import { cn } from "@/lib/utils/cn";

import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  type DialogContentProps,
} from "./dialog";

/** Matches Tailwind's `sm` breakpoint: below it the dialog becomes a bottom sheet. */
const DESKTOP_QUERY = "(min-width: 40rem)";

function subscribeToViewport(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** `true` from `sm` up. Renders as mobile on the server and corrects itself on hydration. */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribeToViewport,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

const ModeContext = createContext(false);

export interface ResponsiveDialogProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}

/**
 * One API, two presentations: a draggable bottom sheet on phones, a centred dialog from `sm` up.
 * Use it for every modal a phone user will meet (share, add to collection, pick a company…).
 *
 * @example
 * <ResponsiveDialog>
 *   <ResponsiveDialogTrigger asChild><Button>Share</Button></ResponsiveDialogTrigger>
 *   <ResponsiveDialogContent>
 *     <ResponsiveDialogHeader>
 *       <ResponsiveDialogTitle>Share this index</ResponsiveDialogTitle>
 *       <ResponsiveDialogDescription>Anyone with the link can view it.</ResponsiveDialogDescription>
 *     </ResponsiveDialogHeader>
 *     <ResponsiveDialogBody>…</ResponsiveDialogBody>
 *     <ResponsiveDialogFooter><Button>Copy link</Button></ResponsiveDialogFooter>
 *   </ResponsiveDialogContent>
 * </ResponsiveDialog>
 */
export function ResponsiveDialog({ children, ...props }: ResponsiveDialogProps) {
  const isDesktop = useIsDesktop();
  return (
    <ModeContext value={isDesktop}>
      {isDesktop ? (
        <DialogPrimitive.Root {...props}>{children}</DialogPrimitive.Root>
      ) : (
        // vaul leaves focus outside the sheet unless autoFocus is set, which also defeats the
        // focus trap: keyboard users would tab through the page behind the scrim.
        <Drawer.Root autoFocus {...props}>
          {children}
        </Drawer.Root>
      )}
    </ModeContext>
  );
}

export function ResponsiveDialogTrigger(
  props: React.ComponentProps<typeof DialogPrimitive.Trigger>,
) {
  return use(ModeContext) ? <DialogPrimitive.Trigger {...props} /> : <Drawer.Trigger {...props} />;
}

export function ResponsiveDialogClose(props: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return use(ModeContext) ? <DialogPrimitive.Close {...props} /> : <Drawer.Close {...props} />;
}

export interface ResponsiveDialogContentProps extends Omit<DialogContentProps, "hideClose"> {
  children: React.ReactNode;
}

export function ResponsiveDialogContent({
  size,
  className,
  children,
  ...props
}: ResponsiveDialogContentProps) {
  if (use(ModeContext)) {
    return (
      <DialogContent size={size} className={className} {...props}>
        {children}
      </DialogContent>
    );
  }
  return (
    <Drawer.Portal>
      <Drawer.Overlay className="z-overlay bg-scrim fixed inset-0" />
      <Drawer.Content
        data-slot="drawer"
        className={cn(
          "z-modal border-line bg-raised pb-safe text-ink fixed inset-x-0 bottom-0 flex max-h-[92dvh] flex-col rounded-t-2xl border-t shadow-lg outline-none",
          className,
        )}
        {...props}
      >
        <div aria-hidden className="bg-line-strong mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full" />
        {children}
      </Drawer.Content>
    </Drawer.Portal>
  );
}

export function ResponsiveDialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return use(ModeContext) ? (
    <DialogHeader className={className} {...props} />
  ) : (
    <div className={cn("flex flex-col gap-1.5 px-5 pt-4 pb-2", className)} {...props} />
  );
}

export function ResponsiveDialogTitle(props: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return use(ModeContext) ? (
    <DialogTitle {...props} />
  ) : (
    <Drawer.Title {...props} className={cn("heading-lg text-ink", props.className)} />
  );
}

export function ResponsiveDialogDescription(
  props: React.ComponentProps<typeof DialogPrimitive.Description>,
) {
  return use(ModeContext) ? (
    <DialogDescription {...props} />
  ) : (
    <Drawer.Description {...props} className={cn("text-ink-secondary text-sm", props.className)} />
  );
}

export function ResponsiveDialogBody({ className, ...props }: React.ComponentProps<"div">) {
  return use(ModeContext) ? (
    <DialogBody className={className} {...props} />
  ) : (
    <div className={cn("min-h-0 flex-1 overflow-y-auto px-5 py-3", className)} {...props} />
  );
}

export function ResponsiveDialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return use(ModeContext) ? (
    <DialogFooter className={className} {...props} />
  ) : (
    <div className={cn("flex flex-col-reverse gap-2 px-5 pt-2 pb-5", className)} {...props} />
  );
}
