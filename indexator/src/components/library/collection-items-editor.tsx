"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";

import { IndexCard } from "@/components/index";
import { Button, ConfirmDialog, IconButton, toast, toastResult } from "@/components/ui";
import type { IndexCardData } from "@/lib/indices/types";
import { removeFromCollectionAction, reorderCollectionAction } from "@/lib/social/actions";

import { moveItem } from "./params";

/**
 * The owner's view of a collection's indices: each card has "Move up" / "Move down" buttons (large
 * touch targets, keyboard reachable, focus follows the moved card) and "Remove". Reordering is
 * optimistic and rolls back if the server refuses.
 */
export function CollectionItemsEditor({
  collectionId,
  items,
}: {
  collectionId: string;
  items: IndexCardData[];
}) {
  const router = useRouter();
  const [order, setOrder] = useState(items);
  const [status, setStatus] = useState("");
  const [, startTransition] = useTransition();

  function move(position: number, step: -1 | 1) {
    const previous = order;
    const next = moveItem(order, position, step);
    const moved = order[position];
    setOrder(next);
    const target = position + step;
    setStatus(`Moved “${moved.name}” to position ${target + 1} of ${next.length}.`);
    requestAnimationFrame(() => {
      const wanted = document.querySelector<HTMLButtonElement>(
        `[data-move="${moved.id}:${step}"]:not(:disabled)`,
      );
      const fallback = document.querySelector<HTMLButtonElement>(
        `[data-move="${moved.id}:${-step}"]`,
      );
      (wanted ?? fallback)?.focus();
    });
    startTransition(async () => {
      const result = await reorderCollectionAction({
        collectionId,
        indexIds: next.map((item) => item.id),
      });
      if (!result.ok) {
        setOrder(previous);
        setStatus("");
        toast.error(result.error);
      }
    });
  }

  async function remove(item: IndexCardData) {
    const result = await removeFromCollectionAction({ collectionId, indexId: item.id });
    if (!toastResult(result, `Removed “${item.name}” from the collection`)) return false;
    setOrder((current) => current.filter((entry) => entry.id !== item.id));
    router.refresh();
    return true;
  }

  return (
    <>
      <p aria-live="polite" className="sr-only">
        {status}
      </p>
      <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {order.map((item, position) => (
          <li key={item.id} className="flex min-w-0 flex-col gap-2" data-testid="collection-item">
            <IndexCard index={item} signedIn className="flex-1" />
            <div className="flex items-center gap-1">
              <span className="text-ink-tertiary mr-auto font-mono text-xs tabular-nums">
                {position + 1} of {order.length}
              </span>
              <IconButton
                variant="ghost"
                aria-label={`Move “${item.name}” up`}
                data-move={`${item.id}:-1`}
                disabled={position === 0}
                onClick={() => move(position, -1)}
              >
                <ArrowUp aria-hidden />
              </IconButton>
              <IconButton
                variant="ghost"
                aria-label={`Move “${item.name}” down`}
                data-move={`${item.id}:1`}
                disabled={position === order.length - 1}
                onClick={() => move(position, 1)}
              >
                <ArrowDown aria-hidden />
              </IconButton>
              <ConfirmDialog
                title={`Remove “${item.name}”?`}
                description="It is taken out of this collection only. The index itself and your follow or save stay as they are."
                confirmLabel="Remove"
                onConfirm={() => remove(item)}
                trigger={
                  <Button variant="ghost" leadingIcon={<X aria-hidden />}>
                    Remove
                  </Button>
                }
              />
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
