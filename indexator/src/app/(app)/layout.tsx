import { Suspense } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { CommandPalette } from "@/components/search/command-palette";
import { NotificationsBadge } from "@/components/social/notifications-badge";

/**
 * Everything inside the main application chrome (sidebar on desktop, tab bar on phones).
 * The shell is static; pages below put their own data-reading components inside Suspense.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell
      search={<CommandPalette />}
      notificationsBadge={
        <Suspense fallback={null}>
          <NotificationsBadge />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  );
}
