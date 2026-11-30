"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Eye, EyeOff, Pencil, Trash2 } from "lucide-react";

import { FollowIndexButton } from "@/components/social";
import { Button, ConfirmDialog, toastResult } from "@/components/ui";
import { deleteIndexAction, setVisibilityAction } from "@/lib/indices/actions";
import type { IndexCardData } from "@/lib/indices/types";

export type CardActionsKind = "owned" | "draft" | "following";

/**
 * The tools under a card in the library: a draft continues in the builder or is deleted; a
 * published index of one's own is edited, switched public/private or deleted; a followed index can
 * be unfollowed. Every change goes through the index / social server actions and refreshes the page.
 */
export function CardActions({ kind, index }: { kind: CardActionsKind; index: IndexCardData }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  if (kind === "following") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <FollowIndexButton
          indexId={index.id}
          following={index.viewer.following}
          followersCount={index.followersCount}
          isOwner={index.viewer.isOwner}
          signedIn
          size="sm"
        />
      </div>
    );
  }

  async function remove() {
    const result = await deleteIndexAction({ id: index.id });
    if (toastResult(result, `“${index.name}” was deleted`)) router.refresh();
    return result.ok;
  }

  const deleteButton = (
    <ConfirmDialog
      title={`Delete “${index.name}”?`}
      description={
        kind === "draft"
          ? "The draft and everything entered in it are removed for good."
          : "The index, its track record, comments and followers are removed for good, and its link stops working. This cannot be undone."
      }
      confirmLabel={kind === "draft" ? "Delete draft" : "Delete index"}
      tone="danger"
      onConfirm={remove}
      trigger={
        <Button variant="ghost" size="sm" leadingIcon={<Trash2 aria-hidden />}>
          Delete
        </Button>
      }
    />
  );

  if (kind === "draft") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="secondary" size="sm" leadingIcon={<Pencil aria-hidden />}>
          <Link href={`/create?draft=${encodeURIComponent(index.id)}`}>Continue editing</Link>
        </Button>
        {deleteButton}
      </div>
    );
  }

  const isPublic = index.visibility === "public";
  function toggleVisibility() {
    startTransition(async () => {
      const result = await setVisibilityAction({
        id: index.id,
        visibility: isPublic ? "private" : "public",
      });
      if (
        toastResult(
          result,
          isPublic ? `“${index.name}” is now private` : `“${index.name}” is now public`,
        )
      ) {
        router.refresh();
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild variant="secondary" size="sm" leadingIcon={<Pencil aria-hidden />}>
        <Link href={`/i/${index.slug}/edit`}>Edit</Link>
      </Button>
      <Button
        variant="outline"
        size="sm"
        loading={pending}
        onClick={toggleVisibility}
        leadingIcon={isPublic ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
      >
        {isPublic ? "Make private" : "Make public"}
      </Button>
      {deleteButton}
    </div>
  );
}
