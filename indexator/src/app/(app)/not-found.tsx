import type { Metadata } from "next";
import Link from "next/link";

import { StatusScreen } from "@/components/layout/status-screen";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Not found",
  robots: { index: false, follow: false },
};

export default function AppNotFound() {
  return (
    <StatusScreen
      variant="inline"
      eyebrow="404"
      title="This page is not in the index."
      body="It may have been moved or removed, or it may not be available to you. Check the address, or carry on from one of these."
      actions={
        <>
          <Button asChild>
            <Link href="/explore">Explore indices</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/search">Search</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href="/">Go to Home</Link>
          </Button>
        </>
      }
    />
  );
}
