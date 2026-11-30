"use client";

import Link from "next/link";

import { markNotificationReadAction } from "@/lib/social/actions";

/**
 * The link of a notification row: covers the row and, when the notification is unread, marks
 * it read as it is opened (fire and forget; the next page render shows the new count).
 */
export function MarkReadLink({
  id,
  href,
  unread,
  children,
}: {
  id: string;
  href: string;
  unread: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={unread ? () => void markNotificationReadAction({ id }) : undefined}
      className="rounded-xs focus-ring after:absolute after:inset-0 after:rounded-lg"
    >
      {children}
    </Link>
  );
}
