import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Bell, Compass, Settings } from "lucide-react";

import { PageContainer } from "@/components/layout";
import { Button, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getUnreadNotificationCount, listNotifications } from "@/lib/social";

import { NotificationList } from "./notification-list";

export const metadata: Metadata = {
  title: "Notifications",
  description: "New followers, likes, comments and other activity around your indices.",
  robots: { index: false, follow: false },
};

export default function NotificationsPage() {
  return (
    <PageContainer width="narrow" className="gap-6 lg:gap-8">
      <PageHeader
        title="Notifications"
        description="Activity around you and your indices."
        actions={
          <Button asChild variant="ghost" leadingIcon={<Settings aria-hidden />}>
            <Link href="/settings#notifications">Notification settings</Link>
          </Button>
        }
      />
      <Suspense fallback={<NotificationsSkeleton />}>
        <Notifications />
      </Suspense>
    </PageContainer>
  );
}

async function Notifications() {
  const user = await requireUser("/notifications");
  const [page, unreadCount] = await Promise.all([
    listNotifications(user.id),
    getUnreadNotificationCount(user.id),
  ]);
  // After the session read: request time, so the clock may be read.
  const now = new Date();

  if (page.items.length === 0) {
    return (
      <EmptyState
        framed
        icon={<Bell aria-hidden />}
        title="No notifications yet"
        body="When someone follows you, or likes, comments on or follows one of your indices, you will see it here."
        action={
          <Button asChild variant="outline" leadingIcon={<Compass aria-hidden />}>
            <Link href="/explore">Explore indices</Link>
          </Button>
        }
      />
    );
  }
  return <NotificationList first={page} unreadCount={unreadCount} now={now} />;
}

function NotificationsSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden>
      <div className="flex min-h-11 items-center justify-between">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-11 w-40 rounded-lg" />
      </div>
      <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="flex items-start gap-3 p-4">
            <Skeleton className="size-10 shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-full max-w-md" />
              <Skeleton className="h-3.5 w-20" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
