"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Eye, EyeOff, GitCompareArrows, MoreHorizontal, Pencil, Share2, Trash2 } from "lucide-react";
import { useState } from "react";

import { ShareDialog } from "@/components/index";
import { FollowIndexButton, LikeButton, SaveButton } from "@/components/social";
import {
  Button,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  Switch,
  toast,
} from "@/components/ui";
import type { IndexStatus, IndexVisibility } from "@/lib/domain/methodology";
import { deleteIndexAction, setVisibilityAction } from "@/lib/indices/actions";
import { cn } from "@/lib/utils/cn";

export interface ActionIndex {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  visibility: IndexVisibility;
  status: IndexStatus;
}

export interface ActionViewer {
  isSignedIn: boolean;
  isOwner: boolean;
  following: boolean;
  saved: boolean;
  liked: boolean;
}

const VISIBILITY_COPY: Record<
  IndexVisibility,
  { title: (name: string) => string; description: string; confirm: string; done: string }
> = {
  public: {
    title: (name) => `Make “${name}” public?`,
    description:
      "Anyone with the link will be able to open it, and it can appear in Explore, in search and on your profile. People who follow you are told about it.",
    confirm: "Make public",
    done: "This index is now public.",
  },
  private: {
    title: (name) => `Make “${name}” private?`,
    description:
      "Only you will be able to open it. Its link will show a not-found page to everyone else, including the people who follow it today.",
    confirm: "Make private",
    done: "This index is now private.",
  },
};

/** Changes the visibility of a published index and refreshes the page on success. */
function useVisibility(index: ActionIndex) {
  const router = useRouter();
  return async (visibility: IndexVisibility): Promise<boolean> => {
    const result = await setVisibilityAction({ id: index.id, visibility });
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    toast.success(VISIBILITY_COPY[visibility].done);
    router.refresh();
    return true;
  };
}

/** Which visibility is being asked for. The target outlives `open` so the text holds while the dialog closes. */
interface VisibilityRequest {
  target: IndexVisibility;
  open: boolean;
}

const NO_REQUEST: VisibilityRequest = { target: "private", open: false };

function VisibilityConfirm({
  index,
  request,
  onClose,
}: {
  index: ActionIndex;
  request: VisibilityRequest;
  onClose: () => void;
}) {
  const change = useVisibility(index);
  const copy = VISIBILITY_COPY[request.target];
  return (
    <ConfirmDialog
      open={request.open}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={copy.title(index.name)}
      description={copy.description}
      confirmLabel={copy.confirm}
      onConfirm={() => change(request.target)}
    />
  );
}

export interface IndexActionsProps {
  index: ActionIndex;
  counts: { followers: number; likes: number };
  viewer: ActionViewer;
  /**
   * `inline` is the labelled row in the page header (desktop); `bar` is the compact row that
   * sticks to the bottom of the screen on phones, with the secondary actions in its menu.
   */
  layout: "inline" | "bar";
  className?: string;
}

/**
 * Everything a visitor can do with an index — follow, like, save to collections, share, make
 * their own version, compare — plus the owner's edit, visibility and delete.
 */
export function IndexActions({ index, counts, viewer, layout, className }: IndexActionsProps) {
  const router = useRouter();
  const changeVisibility = useVisibility(index);
  const [visibilityRequest, setVisibilityRequest] = useState(NO_REQUEST);
  const [deleting, setDeleting] = useState(false);

  const bar = layout === "bar";
  const isDraft = index.status === "draft";
  const signedIn = viewer.isSignedIn;
  const editHref = isDraft ? `/create?draft=${index.id}` : `/i/${index.slug}/edit`;
  const duplicateHref = `/create?from=${encodeURIComponent(index.slug)}`;
  const compareHref = `/compare?i=${encodeURIComponent(index.slug)}`;
  const canChangeVisibility = viewer.isOwner && !isDraft;
  const showMenu = viewer.isOwner || (bar && !isDraft);

  async function deleteIndex(): Promise<boolean> {
    const result = await deleteIndexAction({ id: index.id });
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    toast.success(`“${index.name}” was deleted.`);
    router.replace("/library");
    return true;
  }

  return (
    <div
      data-slot="index-actions"
      data-layout={layout}
      className={cn("flex items-center gap-2", !bar && "flex-wrap", className)}
    >
      {viewer.isOwner ? (
        <Button asChild leadingIcon={<Pencil aria-hidden />} className={cn(bar && "flex-1")}>
          <Link href={editHref}>{isDraft ? "Continue editing" : "Edit"}</Link>
        </Button>
      ) : (
        <FollowIndexButton
          indexId={index.id}
          following={viewer.following}
          followersCount={counts.followers}
          signedIn={signedIn}
          className={cn(bar && "flex-1")}
        />
      )}

      {isDraft ? null : (
        <>
          <LikeButton
            indexId={index.id}
            liked={viewer.liked}
            likesCount={counts.likes}
            signedIn={signedIn}
          />
          <SaveButton
            indexId={index.id}
            saved={viewer.saved}
            signedIn={signedIn}
            iconOnly={bar}
            variant={bar ? "ghost" : "outline"}
          />
        </>
      )}

      <ShareDialog
        index={index}
        onMakePublic={
          canChangeVisibility && index.visibility === "private"
            ? async () => {
                await changeVisibility("public");
              }
            : undefined
        }
        trigger={
          bar ? (
            <IconButton variant="ghost" aria-label="Share" tooltip={false}>
              <Share2 aria-hidden />
            </IconButton>
          ) : (
            <Button variant="outline" leadingIcon={<Share2 aria-hidden />}>
              Share
            </Button>
          )
        }
      />

      {!bar && !isDraft ? (
        <>
          <Button asChild variant="ghost" leadingIcon={<Copy aria-hidden />}>
            <Link href={duplicateHref}>Duplicate</Link>
          </Button>
          <Button asChild variant="ghost" leadingIcon={<GitCompareArrows aria-hidden />}>
            <Link href={compareHref}>Compare</Link>
          </Button>
        </>
      ) : null}

      {showMenu ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton variant="ghost" aria-label="More actions" tooltip={false}>
              <MoreHorizontal aria-hidden />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {bar && !isDraft ? (
              <>
                <DropdownMenuItem asChild>
                  <Link href={duplicateHref}>
                    <Copy aria-hidden />
                    Duplicate
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href={compareHref}>
                    <GitCompareArrows aria-hidden />
                    Compare
                  </Link>
                </DropdownMenuItem>
              </>
            ) : null}
            {viewer.isOwner ? (
              <>
                {bar && !isDraft ? <DropdownMenuSeparator /> : null}
                {canChangeVisibility ? (
                  <DropdownMenuItem
                    onSelect={() =>
                      setVisibilityRequest({
                        target: index.visibility === "public" ? "private" : "public",
                        open: true,
                      })
                    }
                  >
                    {index.visibility === "public" ? (
                      <EyeOff aria-hidden />
                    ) : (
                      <Eye aria-hidden />
                    )}
                    {index.visibility === "public" ? "Make private" : "Make public"}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem destructive onSelect={() => setDeleting(true)}>
                  <Trash2 aria-hidden />
                  {isDraft ? "Delete draft" : "Delete index"}
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}

      {viewer.isOwner ? (
        <>
          <VisibilityConfirm
            index={index}
            request={visibilityRequest}
            onClose={() => setVisibilityRequest((previous) => ({ ...previous, open: false }))}
          />
          <ConfirmDialog
            open={deleting}
            onOpenChange={setDeleting}
            tone="danger"
            title={`Delete “${index.name}”?`}
            description={
              isDraft
                ? "The draft and everything in it will be removed. This cannot be undone."
                : "Its history, followers, likes and comments will be removed, and its link will stop working. This cannot be undone."
            }
            confirmLabel={isDraft ? "Delete draft" : "Delete index"}
            onConfirm={deleteIndex}
          />
        </>
      ) : null}
    </div>
  );
}

/** The owner panel's public / private switch. Asks before it changes anything. */
export function VisibilitySwitch({ index }: { index: ActionIndex }) {
  const [request, setRequest] = useState(NO_REQUEST);
  const isPublic = index.visibility === "public";
  return (
    <>
      <Switch
        trailing
        label="Public"
        description={
          isPublic
            ? "Anyone with the link can open this index, and it can appear in Explore and search."
            : "Only you can open this index. Everyone else gets a not-found page."
        }
        checked={isPublic}
        onCheckedChange={(checked) =>
          setRequest({ target: checked ? "public" : "private", open: true })
        }
      />
      <VisibilityConfirm
        index={index}
        request={request}
        onClose={() => setRequest((previous) => ({ ...previous, open: false }))}
      />
    </>
  );
}
