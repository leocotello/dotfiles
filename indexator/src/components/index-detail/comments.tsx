"use client";

import Link from "next/link";
import { MessageSquare, Reply, Trash2 } from "lucide-react";
import { useId, useOptimistic, useRef, useState, useTransition } from "react";

import { AuthPrompt, formatRelativeTime } from "@/components/social";
import {
  Avatar,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  LoadMore,
  Textarea,
  toast,
} from "@/components/ui";
import { addCommentAction, deleteCommentAction } from "@/lib/social/actions";
import { COMMENT_MAX_LENGTH } from "@/lib/social/schemas";
import type { CommentItem, CommentPage, CommentThread, UserSummary } from "@/lib/social/types";
import { cn } from "@/lib/utils/cn";

import { loadCommentsAction } from "./actions";

export interface CommentsProps {
  indexId: string;
  /** The first page, as the server rendered it. Replaced after every `refresh()`. */
  initialPage: CommentPage;
  /** The signed-in viewer, or `null` for a guest. */
  viewer: UserSummary | null;
  /** The request's time, for relative dates. */
  now: Date;
}

/** A comment the viewer is posting: shown at once, replaced by the server's copy. */
interface PendingComment extends CommentItem {
  pending: true;
}

type ShownComment = CommentItem & { pending?: boolean };

function mergeById<T extends { id: string }>(...lists: readonly (readonly T[])[]): T[] {
  const seen = new Map<string, T>();
  for (const list of lists) for (const item of list) seen.set(item.id, item);
  return [...seen.values()];
}

const UNREACHABLE = "Could not reach the server. Check your connection and try again.";

/** Runs a server action; a network failure (a rejected call) comes back as `null`. */
async function reach<T>(call: () => Promise<T>): Promise<T | null> {
  try {
    return await call();
  } catch {
    return null;
  }
}

function byDate(a: CommentItem, b: CommentItem): number {
  return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
}

/**
 * The discussion under an index: threads with one level of replies, oldest first, newer ones
 * through "Load more". Posting is optimistic; deleting asks first. Guests get the sign-in prompt.
 */
export function Comments({ indexId, initialPage, viewer, now }: CommentsProps) {
  const [more, setMore] = useState<CommentThread[]>([]);
  const [cursor, setCursor] = useState<{ from: CommentPage; value: string | null } | null>(null);
  const [added, setAdded] = useState<CommentItem[]>([]);
  const [deleted, setDeleted] = useState<ReadonlySet<string>>(new Set());
  const [optimistic, addOptimistic] = useOptimistic<PendingComment[], PendingComment>(
    [],
    (state, item) => [...state, item],
  );
  const [loadingMore, startLoading] = useTransition();
  const [authOpen, setAuthOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  // The cursor of the last page loaded here, as long as the server's first page is unchanged.
  const nextCursor = cursor && cursor.from === initialPage ? cursor.value : initialPage.nextCursor;

  const local: ShownComment[] = [...added, ...optimistic];
  const threads = mergeById<CommentThread>(initialPage.threads, more)
    .concat(
      local.filter((item) => item.parentId === null).map((item) => ({ ...item, replies: [] })),
    )
    .filter((thread, position, list) => list.findIndex((t) => t.id === thread.id) === position)
    .map((thread) => ({
      ...thread,
      replies: mergeById<ShownComment>(
        thread.replies,
        local.filter((item) => item.parentId === thread.id),
      )
        .filter((reply) => !deleted.has(reply.id))
        .sort(byDate),
    }))
    .flatMap((thread): CommentThread[] => {
      if (!deleted.has(thread.id)) return [thread];
      if (thread.replies.length === 0) return [];
      return [{ ...thread, isDeleted: true, body: null, author: null, canDelete: false }];
    });

  function loadMore() {
    if (!nextCursor) return;
    startLoading(async () => {
      const result = await reach(() => loadCommentsAction({ indexId, cursor: nextCursor }));
      if (!result) {
        toast.error(UNREACHABLE);
        return;
      }
      if (!result.ok) {
        toast.error("More comments could not be loaded. Try again.");
        return;
      }
      setMore((previous) => mergeById(previous, result.page.threads));
      setCursor({ from: initialPage, value: result.page.nextCursor });
      setAnnouncement(`${result.page.threads.length} more comments loaded`);
    });
  }

  async function post(body: string, parentId: string | null): Promise<boolean> {
    if (!viewer) {
      setAuthOpen(true);
      return false;
    }
    addOptimistic({
      id: `pending-${Date.now()}`,
      indexId,
      parentId,
      body,
      isDeleted: false,
      createdAt: new Date(),
      author: viewer,
      isByIndexOwner: false,
      canDelete: false,
      pending: true,
    });
    const result = await reach(() =>
      addCommentAction({ indexId, body, parentId: parentId ?? undefined }),
    );
    if (!result) {
      toast.error(`${UNREACHABLE} Your comment is still in the box.`);
      return false;
    }
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    setAdded((previous) => [...previous, result.comment]);
    setAnnouncement(parentId ? "Reply posted" : "Comment posted");
    return true;
  }

  async function remove(comment: CommentItem): Promise<boolean> {
    const result = await reach(() => deleteCommentAction({ commentId: comment.id }));
    if (!result) {
      toast.error(UNREACHABLE);
      return false;
    }
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    setDeleted((previous) => new Set(previous).add(comment.id));
    setAnnouncement("Comment deleted");
    return true;
  }

  const shownCount = threads.reduce((sum, thread) => sum + 1 + thread.replies.length, 0);

  return (
    <div className="flex flex-col gap-5">
      <Composer
        onSubmit={(body) => post(body, null)}
        signedIn={viewer !== null}
        onSignIn={() => setAuthOpen(true)}
        label="Add a comment"
        placeholder="Share what you think about this idea…"
        submitLabel="Post comment"
      />

      {threads.length === 0 ? (
        <EmptyState
          framed
          size="sm"
          icon={<MessageSquare aria-hidden />}
          title="No comments yet"
          body="Start the conversation: what do you make of this idea?"
        />
      ) : (
        <ol className="flex flex-col divide-y divide-line" aria-label="Comments">
          {threads.map((thread) => (
            <ThreadItem
              key={thread.id}
              thread={thread}
              now={now}
              viewerId={viewer?.id ?? null}
              onDelete={remove}
              onReply={(body) => post(body, thread.id)}
              onSignIn={() => setAuthOpen(true)}
            />
          ))}
        </ol>
      )}

      {nextCursor ? (
        <LoadMore
          shown={shownCount}
          total={Math.max(initialPage.total, shownCount)}
          loading={loadingMore}
          onClick={loadMore}
        >
          Load newer comments
        </LoadMore>
      ) : null}

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <AuthPrompt open={authOpen} onOpenChange={setAuthOpen} reason="generic" />
    </div>
  );
}

function ThreadItem({
  thread,
  now,
  viewerId,
  onDelete,
  onReply,
  onSignIn,
}: {
  thread: CommentThread;
  now: Date;
  viewerId: string | null;
  onDelete: (comment: CommentItem) => Promise<boolean>;
  onReply: (body: string) => Promise<boolean>;
  onSignIn: () => void;
}) {
  const [replying, setReplying] = useState(false);
  const replyButtonRef = useRef<HTMLButtonElement>(null);
  const author = thread.author?.displayName ?? "this comment";
  const canReply = !thread.isDeleted && !(thread as ShownComment).pending;
  return (
    <li className="py-4 first:pt-0">
      <CommentView
        comment={thread}
        now={now}
        viewerId={viewerId}
        onDelete={onDelete}
        action={
          canReply ? (
            <Button
              ref={replyButtonRef}
              variant="ghost"
              size="sm"
              leadingIcon={<Reply aria-hidden />}
              aria-label={`Reply to ${author}`}
              aria-expanded={replying}
              onClick={() => (viewerId ? setReplying((open) => !open) : onSignIn())}
            >
              Reply
            </Button>
          ) : null
        }
      />
      {thread.replies.length > 0 ? (
        <ol
          className="mt-3 ml-4 flex flex-col gap-4 border-l border-line pl-4 sm:ml-11"
          aria-label={`Replies to ${author}`}
        >
          {thread.replies.map((reply) => (
            <li key={reply.id}>
              <CommentView comment={reply} now={now} viewerId={viewerId} onDelete={onDelete} />
            </li>
          ))}
        </ol>
      ) : null}
      {replying && canReply ? (
        <div className="mt-3 ml-4 sm:ml-11">
          <Composer
            onSubmit={onReply}
            signedIn={viewerId !== null}
            onSignIn={onSignIn}
            label={`Reply to ${author}`}
            placeholder={`Reply to ${author}…`}
            submitLabel="Post reply"
            autoFocus
            onCancel={() => {
              setReplying(false);
              // The composer unmounts; focus goes back to the control that opened it.
              requestAnimationFrame(() => replyButtonRef.current?.focus());
            }}
          />
        </div>
      ) : null}
    </li>
  );
}

function CommentView({
  comment,
  now,
  viewerId,
  onDelete,
  action,
}: {
  comment: ShownComment;
  now: Date;
  viewerId: string | null;
  onDelete: (comment: CommentItem) => Promise<boolean>;
  /** A further control in the comment's action row (Reply). */
  action?: React.ReactNode;
}) {
  const [confirming, setConfirming] = useState(false);
  const createdAt = new Date(comment.createdAt);

  if (comment.isDeleted || !comment.author) {
    return (
      <div id={`comment-${comment.id}`} className="flex items-center gap-3">
        <span aria-hidden className="size-8 shrink-0 rounded-full bg-fill" />
        <p className="text-sm text-ink-tertiary italic">This comment was deleted.</p>
      </div>
    );
  }

  const own = viewerId !== null && comment.author.id === viewerId;
  return (
    <article
      id={`comment-${comment.id}`}
      aria-busy={comment.pending || undefined}
      className={cn("flex gap-3", comment.pending && "opacity-60")}
    >
      <Avatar
        name={comment.author.displayName}
        src={comment.author.avatarUrl}
        color={comment.author.avatarColor}
        size="sm"
        decorative
        className="mt-0.5"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
          <Link
            href={`/u/${comment.author.username}`}
            className="rounded-sm font-medium text-ink focus-ring hover:text-accent-ink"
          >
            {comment.author.displayName}
          </Link>
          {comment.isByIndexOwner ? (
            <Badge size="sm" variant="accent">
              Creator
            </Badge>
          ) : null}
          <time
            dateTime={createdAt.toISOString()}
            className="text-xs text-ink-tertiary"
            title={createdAt.toUTCString()}
          >
            {comment.pending ? "Posting…" : formatRelativeTime(createdAt, now)}
          </time>
        </p>
        <p className="text-sm break-words whitespace-pre-line text-ink">{comment.body}</p>
        {(comment.canDelete && !comment.pending) || action ? (
          <div className="-ml-2.5 flex flex-wrap gap-1">
            {action}
            {comment.canDelete && !comment.pending ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  leadingIcon={<Trash2 aria-hidden />}
                  onClick={() => setConfirming(true)}
                  aria-label={
                    own ? "Delete your comment" : `Remove comment by ${comment.author.displayName}`
                  }
                >
                  {own ? "Delete" : "Remove"}
                </Button>
                <ConfirmDialog
                  open={confirming}
                  onOpenChange={setConfirming}
                  tone="danger"
                  title={own ? "Delete your comment?" : "Remove this comment?"}
                  description={
                    own
                      ? "It will be removed for everyone. Replies stay, under a “deleted” note."
                      : "As the creator of this index you can remove comments. Replies stay, under a “deleted” note."
                  }
                  confirmLabel={own ? "Delete comment" : "Remove comment"}
                  onConfirm={() => onDelete(comment)}
                />
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function Composer({
  onSubmit,
  signedIn,
  onSignIn,
  label,
  placeholder,
  submitLabel,
  autoFocus,
  onCancel,
}: {
  onSubmit: (body: string) => Promise<boolean>;
  signedIn: boolean;
  onSignIn: () => void;
  label: string;
  placeholder: string;
  submitLabel: string;
  autoFocus?: boolean;
  onCancel?: () => void;
}) {
  const id = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState("");
  const [pending, startTransition] = useTransition();
  const trimmed = body.trim();

  if (!signedIn) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sunken px-4 py-3">
        <p className="text-sm text-ink-secondary">Sign in to join the conversation.</p>
        <Button variant="outline" size="sm" onClick={onSignIn}>
          {label}
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!trimmed || pending) return;
        const text = body;
        setBody("");
        // The submit button disables while the box is empty; keep focus in the composer rather
        // than letting it fall back to the page.
        textareaRef.current?.focus();
        startTransition(async () => {
          const ok = await onSubmit(text);
          if (!ok) setBody(text);
          else onCancel?.();
        });
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Textarea
        ref={textareaRef}
        id={id}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder={placeholder}
        maxLength={COMMENT_MAX_LENGTH}
        showCount
        autoGrow
        rows={2}
        maxRows={10}
        autoFocus={autoFocus}
      />
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="sm" loading={pending} disabled={!trimmed}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
