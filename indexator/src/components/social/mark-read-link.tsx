"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { markNotificationReadAction } from "@/lib/social/actions";

/**
 * The link of a notification row: covers the row and, when the notification is unread, marks
 * it read as it is opened. A plain click waits for the write before navigating, so the next page
 * (and the shell's unread badge) already reflects it; modified clicks (new tab) fire and forget.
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
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function onClick(event: React.MouseEvent<HTMLAnchorElement>) {
    if (!unread) return;
    const modified =
      event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (modified) {
      void markNotificationReadAction({ id });
      return;
    }
    event.preventDefault();
    if (pending) return;
    startTransition(async () => {
      await markNotificationReadAction({ id }).catch(() => null);
      router.push(href);
    });
  }

  return (
    <Link
      href={href}
      onClick={onClick}
      aria-busy={pending || undefined}
      className="rounded-xs focus-ring after:absolute after:inset-0 after:rounded-lg"
    >
      {children}
    </Link>
  );
}
