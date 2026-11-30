"use client";

import { useState } from "react";
import { AlertDialog as AlertPrimitive } from "radix-ui";

import { cn } from "@/lib/utils/cn";

import { Button } from "./button";
import { scrim } from "./styles";

export interface ConfirmDialogProps {
  /** The element that opens the dialog. Omit it and drive `open` yourself (e.g. from a menu item). */
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The question, naming the thing: "Delete “AI Revolution”?" */
  title: React.ReactNode;
  /** The consequence, in one or two sentences. */
  description?: React.ReactNode;
  /** A verb that repeats the action: "Delete index", not "OK". */
  confirmLabel: string;
  cancelLabel?: string;
  /** `danger` for anything that cannot be undone. */
  tone?: "default" | "danger";
  /**
   * Runs on confirm. May be async: the button shows progress and the dialog closes when the
   * promise resolves. Return `false` (or throw) to keep it open, e.g. after a failed action.
   */
  onConfirm: () => void | boolean | Promise<void | boolean>;
}

/**
 * Asks before a consequential action. Focus starts on Cancel; Escape cancels.
 *
 * @example
 * <ConfirmDialog trigger={<Button variant="danger">Delete</Button>} tone="danger"
 *   title={`Delete “${name}”?`} description="Its history and followers will be lost. This cannot be undone."
 *   confirmLabel="Delete index" onConfirm={() => deleteIndexAction(id)} />
 */
export function ConfirmDialog({
  trigger,
  open: controlledOpen,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "default",
  onConfirm,
}: ConfirmDialogProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;

  function setOpen(next: boolean) {
    if (pending) return;
    if (controlledOpen === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
  }

  async function confirm() {
    setPending(true);
    let keepOpen = false;
    try {
      keepOpen = (await onConfirm()) === false;
    } catch {
      keepOpen = true;
    }
    setPending(false);
    if (!keepOpen) {
      if (controlledOpen === undefined) setUncontrolledOpen(false);
      onOpenChange?.(false);
    }
  }

  return (
    <AlertPrimitive.Root open={open} onOpenChange={setOpen}>
      {trigger ? <AlertPrimitive.Trigger asChild>{trigger}</AlertPrimitive.Trigger> : null}
      <AlertPrimitive.Portal>
        <AlertPrimitive.Overlay className={scrim} />
        <div className="z-modal pointer-events-none fixed inset-0 grid place-items-end p-4 sm:place-items-center sm:p-6">
          <AlertPrimitive.Content
            data-slot="confirm-dialog"
            className={cn(
              "border-line bg-raised text-ink pointer-events-auto flex w-full flex-col gap-5 rounded-2xl border p-6 shadow-lg outline-none sm:max-w-md",
              "animate-pop-in data-[state=closed]:animate-pop-out",
            )}
          >
            <div className="flex flex-col gap-2">
              <AlertPrimitive.Title className="heading-lg text-ink">{title}</AlertPrimitive.Title>
              {description ? (
                <AlertPrimitive.Description className="text-ink-secondary text-base">
                  {description}
                </AlertPrimitive.Description>
              ) : null}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertPrimitive.Cancel asChild>
                <Button variant="ghost" disabled={pending}>
                  {cancelLabel}
                </Button>
              </AlertPrimitive.Cancel>
              <Button
                variant={tone === "danger" ? "danger" : "primary"}
                loading={pending}
                onClick={confirm}
              >
                {confirmLabel}
              </Button>
            </div>
          </AlertPrimitive.Content>
        </div>
      </AlertPrimitive.Portal>
    </AlertPrimitive.Root>
  );
}
