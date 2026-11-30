"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCw } from "lucide-react";

import { StatusScreen } from "@/components/layout/status-screen";
import { Button } from "@/components/ui/button";

function digestOf(error: unknown): string | undefined {
  if (error instanceof Error && "digest" in error && typeof error.digest === "string")
    return error.digest;
  return undefined;
}

/** Errors inside the app keep the shell: navigation stays usable and the page can be retried. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = digestOf(error);
  return (
    <>
      <title>Something went wrong · Indexator</title>
      <StatusScreen
        variant="inline"
        role="alert"
        eyebrow="Error"
        title="Something went wrong."
        body="An unexpected problem stopped this page from loading. Nothing you saved is lost. Try again, or carry on from another page."
        actions={
          <>
            <Button leadingIcon={<RotateCw />} onClick={() => retry()}>
              Try again
            </Button>
            <Button asChild variant="outline">
              <Link href="/">Go to Home</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/explore">Explore indices</Link>
            </Button>
          </>
        }
        footnote={digest ? `Reference: ${digest}` : undefined}
      />
    </>
  );
}
