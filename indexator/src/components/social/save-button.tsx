"use client";

import { useState, useTransition } from "react";
import { Bookmark, Lock, Plus } from "lucide-react";

import {
  Button,
  Checkbox,
  Input,
  Popover,
  PopoverAnchor,
  PopoverContent,
  Separator,
  Spinner,
  toast,
} from "@/components/ui";
import {
  addToCollectionAction,
  createCollectionAction,
  getCollectionsForIndexAction,
  removeFromCollectionAction,
  setIndexSaveAction,
} from "@/lib/social/actions";
import { COLLECTION_NAME_MAX } from "@/lib/social/schemas";
import type { CollectionMembership } from "@/lib/social/types";
import { cn } from "@/lib/utils/cn";
import { pluralize } from "@/lib/utils/format";

import { AuthPrompt } from "./auth-prompt";
import { reachServer } from "./reach-server";
import { useReaction } from "./use-reaction";

export interface SaveButtonProps {
  indexId: string;
  saved: boolean;
  signedIn?: boolean;
  /** Icon only (cards) or icon + "Save" / "Saved". */
  iconOnly?: boolean;
  size?: "sm" | "md";
  variant?: "ghost" | "outline" | "secondary";
  className?: string;
}

type MenuState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; collections: CollectionMembership[] }
  | { status: "error"; message: string };

/**
 * Saves an index to the viewer's private library and opens a menu to tick collections or
 * create one. A first click saves right away; when saved, a click opens the menu, which also
 * holds "Saved to your library" to unsave.
 */
export function SaveButton({
  indexId,
  saved,
  signedIn,
  iconOnly = true,
  size = "md",
  variant = "ghost",
  className,
}: SaveButtonProps) {
  const reaction = useReaction({
    value: { active: saved, count: 0 },
    signedIn,
    send: async (active) => setIndexSaveAction({ indexId, active }),
  });
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<MenuState>({ status: "idle" });

  async function load() {
    setMenu({ status: "loading" });
    const result = await reachServer(() => getCollectionsForIndexAction({ indexId }));
    if (result.ok) setMenu({ status: "ready", collections: result.collections });
    else if (result.code === "unauthenticated") {
      setOpen(false);
      reaction.setAuthOpen(true);
    } else setMenu({ status: "error", message: result.error });
  }

  function onClick() {
    if (signedIn === false) {
      reaction.setAuthOpen(true);
      return;
    }
    if (!reaction.active) reaction.set(true);
    setOpen(true);
    void load();
  }

  const label = reaction.active ? "Saved" : "Save";
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverAnchor asChild>
          <Button
            variant={variant}
            size={size}
            aria-pressed={reaction.active}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label={
              iconOnly ? (reaction.active ? "Saved, edit collections" : "Save") : undefined
            }
            onClick={onClick}
            leadingIcon={
              <Bookmark aria-hidden className={cn(reaction.active && "fill-current text-accent")} />
            }
            className={cn(
              iconOnly && (size === "sm" ? "w-8 px-0" : "w-10 px-0 pointer-coarse:w-11"),
              className,
            )}
          >
            {iconOnly ? null : label}
          </Button>
        </PopoverAnchor>
        <PopoverContent align="end" className="w-80 p-0" aria-label="Save to collections">
          <SaveMenu
            indexId={indexId}
            saved={reaction.active}
            onSavedChange={(next) => reaction.set(next)}
            menu={menu}
            setMenu={setMenu}
            onRetry={() => void load()}
          />
        </PopoverContent>
      </Popover>
      <AuthPrompt open={reaction.authOpen} onOpenChange={reaction.setAuthOpen} reason="save" />
    </>
  );
}

interface SaveMenuProps {
  indexId: string;
  saved: boolean;
  onSavedChange: (saved: boolean) => void;
  menu: MenuState;
  setMenu: (menu: MenuState) => void;
  onRetry: () => void;
}

function SaveMenu({ indexId, saved, onSavedChange, menu, setMenu, onRetry }: SaveMenuProps) {
  const [name, setName] = useState("");
  const [creating, startCreating] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const collections = menu.status === "ready" ? menu.collections : [];

  function replace(id: string, patch: Partial<CollectionMembership>) {
    setMenu({
      status: "ready",
      collections: collections.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    });
  }

  async function toggle(item: CollectionMembership, contains: boolean) {
    replace(item.id, { containsIndex: contains });
    const input = { collectionId: item.id, indexId };
    const result = await reachServer(() =>
      contains ? addToCollectionAction(input) : removeFromCollectionAction(input),
    );
    if (result.ok) {
      replace(item.id, { containsIndex: contains, itemCount: result.itemCount });
      toast.success(contains ? `Added to ${item.name}` : `Removed from ${item.name}`);
    } else {
      replace(item.id, { containsIndex: !contains });
      toast.error(result.error);
    }
  }

  function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Give the collection a name.");
      return;
    }
    startCreating(async () => {
      const result = await reachServer(() => createCollectionAction({ name: trimmed, indexId }));
      if (!result.ok) {
        setError(
          ("fieldErrors" in result ? result.fieldErrors?.name?.[0] : undefined) ?? result.error,
        );
        return;
      }
      setError(null);
      setName("");
      setMenu({
        status: "ready",
        collections: [
          {
            id: result.id,
            name: result.name,
            isPublic: result.isPublic,
            itemCount: 1,
            containsIndex: true,
          },
          ...collections,
        ],
      });
      toast.success(`Added to ${result.name}`);
    });
  }

  return (
    <div className="flex flex-col">
      <div className="px-4 pt-4 pb-3">
        <Checkbox
          checked={saved}
          onCheckedChange={(checked) => onSavedChange(checked === true)}
          label="Saved to your library"
          description="Only you can see what you save."
        />
      </div>
      <Separator />
      <div className="px-4 pt-3">
        <p className="eyebrow text-ink-tertiary">Collections</p>
      </div>
      <div className="max-h-56 overflow-y-auto px-4 py-2" aria-live="polite">
        {menu.status === "loading" || menu.status === "idle" ? (
          <div className="flex items-center gap-2 py-2">
            <Spinner size="sm" label="Loading collections" />
            <span className="text-sm text-ink-tertiary">Loading collections…</span>
          </div>
        ) : menu.status === "error" ? (
          <div className="flex items-center justify-between gap-2 py-2">
            <span className="text-sm text-loss">{menu.message}</span>
            <Button variant="ghost" size="sm" onClick={onRetry}>
              Retry
            </Button>
          </div>
        ) : collections.length === 0 ? (
          <p className="py-2 text-sm text-ink-tertiary">No collections yet. Create one below.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {collections.map((item) => (
              <li key={item.id} className="py-1.5">
                <Checkbox
                  checked={item.containsIndex}
                  onCheckedChange={(checked) => void toggle(item, checked === true)}
                  label={<span className="break-words">{item.name}</span>}
                  description={
                    <span className="inline-flex items-center gap-1">
                      {item.isPublic ? null : <Lock aria-hidden className="size-3" />}
                      {item.isPublic ? "Public" : "Private"} ·{" "}
                      {pluralize(item.itemCount, "index", "indices")}
                    </span>
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </div>
      <Separator />
      <form onSubmit={create} className="flex flex-col gap-2 p-4" noValidate>
        <label htmlFor={`new-collection-${indexId}`} className="text-sm font-medium text-ink">
          New collection
        </label>
        <div className="flex gap-2">
          <Input
            id={`new-collection-${indexId}`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Ideas to watch"
            maxLength={COLLECTION_NAME_MAX}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `new-collection-${indexId}-error` : undefined}
            className="min-w-0 flex-1"
          />
          <Button
            type="submit"
            variant="secondary"
            loading={creating}
            leadingIcon={<Plus aria-hidden />}
          >
            Create
          </Button>
        </div>
        {error ? (
          <p id={`new-collection-${indexId}-error`} className="text-sm text-loss">
            {error}
          </p>
        ) : (
          <p className="text-xs text-ink-tertiary">
            New collections are private; the index is added to it.
          </p>
        )}
      </form>
    </div>
  );
}
