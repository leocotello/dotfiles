"use client";

import { useState, useTransition } from "react";
import { CheckCheck } from "lucide-react";

import { NotificationItem } from "@/components/social";
import { Button, LoadMore, toast } from "@/components/ui";
import type { NotificationPage, NotificationItem as NotificationData } from "@/lib/social/types";
import { markAllNotificationsReadAction } from "@/lib/social/actions";

import { loadNotificationsAction } from "./actions";

/**
 * The notification rows with "Mark all as read" and "Load more". The first page is server-rendered
 * (and refreshed by the actions' `refresh()`); later pages are appended here.
 */
export function NotificationList({
  first,
  unreadCount,
  now,
}: {
  first: NotificationPage;
  unreadCount: number;
  now: Date;
}) {
  const [more, setMore] = useState<{
    after: string | null;
    items: NotificationData[];
    next: string | null;
  }>({ after: null, items: [], next: null });
  const [allReadAt, setAllReadAt] = useState<Date | null>(null);
  const [loading, startLoading] = useTransition();
  const [marking, startMarking] = useTransition();
  const [announcement, setAnnouncement] = useState("");

  const appended = more.after === first.nextCursor && first.nextCursor !== null ? more : null;
  const cursor = appended ? appended.next : first.nextCursor;
  const seen = new Set(first.items.map((item) => item.id));
  const items = [
    ...first.items,
    ...(appended?.items.filter((item) => !seen.has(item.id)) ?? []),
  ].map((item) =>
    allReadAt && !item.isRead ? { ...item, isRead: true, readAt: allReadAt } : item,
  );
  const unread = allReadAt ? 0 : unreadCount;

  function loadMore() {
    if (!cursor) return;
    startLoading(async () => {
      const page = await loadNotificationsAction({ cursor }).catch(() => null);
      if (!page) {
        toast.error("We could not load more notifications. Please try again.");
        return;
      }
      setMore({
        after: first.nextCursor,
        items: [...(appended?.items ?? []), ...page.items],
        next: page.nextCursor,
      });
      setAnnouncement(`${page.items.length} more notifications loaded.`);
    });
  }

  function markAll() {
    startMarking(async () => {
      const result = await markAllNotificationsReadAction().catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? "We could not mark your notifications as read.");
        return;
      }
      setAllReadAt(new Date());
      setAnnouncement("All notifications marked as read.");
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-secondary" aria-live="polite">
          {unread === 0
            ? "You are all caught up."
            : `${unread} unread ${unread === 1 ? "notification" : "notifications"}`}
        </p>
        {unread > 0 ? (
          <Button
            variant="outline"
            onClick={markAll}
            loading={marking}
            leadingIcon={<CheckCheck aria-hidden />}
          >
            Mark all as read
          </Button>
        ) : null}
      </div>
      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {items.map((notification) => (
          <li key={notification.id}>
            <NotificationItem notification={notification} now={now} />
          </li>
        ))}
      </ul>
      {cursor ? <LoadMore loading={loading} onClick={loadMore} /> : null}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
