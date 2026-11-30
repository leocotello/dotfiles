import { IndexCover } from "@/components/index/index-cover";
import { Avatar } from "@/components/ui";
import type { NotificationItem as NotificationData } from "@/lib/social/types";
import { cn } from "@/lib/utils/cn";

import { MarkReadLink } from "./mark-read-link";
import { formatRelativeTime } from "./time";

export interface NotificationItemProps {
  notification: NotificationData;
  /** The request time, for "5 min ago" (pass the same instant to every row). */
  now: Date;
  className?: string;
}

/**
 * One notification row: who (actor avatar, or the index cover for system notices), the ready
 * sentence, an optional comment excerpt, the time and an unread marker. The row links to
 * `notification.href` and marks itself read when opened.
 */
export function NotificationItem({ notification, now, className }: NotificationItemProps) {
  const { actor, index, comment, isRead } = notification;
  return (
    <div
      data-unread={isRead ? undefined : ""}
      className={cn(
        "relative flex items-start gap-3 rounded-lg px-3 py-3 transition-colors duration-fast hover:bg-fill",
        !isRead && "bg-accent-subtle/40",
        className,
      )}
    >
      <div className="shrink-0 pt-0.5">
        {actor ? (
          <Avatar
            name={actor.displayName}
            src={actor.avatarUrl}
            color={actor.avatarColor}
            size="lg"
            decorative
          />
        ) : index ? (
          <IndexCover icon={index.icon} color={index.color} size="md" />
        ) : (
          <span aria-hidden className="block size-10 rounded-full bg-fill" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-sm text-pretty break-words",
            isRead ? "text-ink-secondary" : "font-medium text-ink",
          )}
        >
          <MarkReadLink id={notification.id} href={notification.href} unread={!isRead}>
            {notification.message}
          </MarkReadLink>
        </p>
        {comment ? (
          <p className="mt-1 line-clamp-2 border-l-2 border-line pl-2 text-sm text-ink-secondary">
            {comment.excerpt}
          </p>
        ) : null}
        <p className="mt-1 text-xs text-ink-tertiary">
          <time dateTime={notification.createdAt.toISOString()}>
            {formatRelativeTime(notification.createdAt, now)}
          </time>
        </p>
      </div>
      {isRead ? null : (
        <span className="mt-2 flex shrink-0 items-center">
          <span aria-hidden className="size-2 rounded-full bg-accent" />
          <span className="sr-only">Unread</span>
        </span>
      )}
    </div>
  );
}
