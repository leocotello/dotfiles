import type { Metadata } from "next";

import AppLayout from "./(app)/layout";
import AppNotFound from "./(app)/not-found";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: false },
};

/** Unmatched URLs get the same 404 screen as the app's own, inside the app shell. */
export default function NotFound() {
  return (
    <AppLayout>
      <AppNotFound />
    </AppLayout>
  );
}
