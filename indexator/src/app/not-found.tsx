import type { Metadata } from "next";
import Link from "next/link";

import { StatusScreen } from "@/components/layout/status-screen";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <StatusScreen
      eyebrow="404"
      title="This page is not in the index."
      body="It may have been moved or removed, or it may not be available to you. Check the address, or start again from one of these."
      actions={
        <>
          <Button asChild>
            <Link href="/">Go to Home</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/explore">Explore indices</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href="/search">Search</Link>
          </Button>
        </>
      }
    />
  );
}
