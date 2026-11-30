import "server-only";

import { getViewer } from "@/lib/auth";
import { getUnreadNotificationCount } from "@/lib/social";

/**
 * The unread count on the shell's notifications link. Reads the session: render it inside
 * `<Suspense fallback={null}>`. Renders nothing for guests and when everything is read.
 */
export async function NotificationsBadge() {
  const viewer = await getViewer();
  if (!viewer) return null;
  const count = await getUnreadNotificationCount(viewer.id);
  if (count === 0) return null;
  return (
    <span
      data-slot="notifications-badge"
      className="absolute top-1 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-2xs leading-none font-semibold text-on-accent tabular-nums ring-2 ring-paper"
    >
      <span aria-hidden>{count > 9 ? "9+" : count}</span>
      <span className="sr-only">{`${count} unread`}</span>
    </span>
  );
}
