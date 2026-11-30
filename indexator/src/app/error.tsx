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

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = digestOf(error);
  return (
    <>
      <title>Something went wrong · Indexator</title>
      <StatusScreen
        eyebrow="Error"
        title="Something went wrong."
        body="An unexpected problem stopped this page from loading. Nothing you entered elsewhere is lost. Try again, or head back home."
        actions={
          <>
            <Button leadingIcon={<RotateCw />} onClick={() => retry()}>
              Try again
            </Button>
            <Button asChild variant="outline">
              <Link href="/">Go to Home</Link>
            </Button>
          </>
        }
        footnote={digest ? `Reference: ${digest}` : undefined}
      />
    </>
  );
}
