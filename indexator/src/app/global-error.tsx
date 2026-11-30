"use client";

import { useEffect } from "react";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { RotateCw } from "lucide-react";

import { StatusScreen } from "@/components/layout/status-screen";
import { themeInitScript } from "@/components/layout/theme";
import { Button, buttonVariants } from "@/components/ui/button";

import { instrumentSerif, instrumentSerifExt } from "./fonts";
import "./globals.css";

function digestOf(error: unknown): string | undefined {
  if (error instanceof Error && "digest" in error && typeof error.digest === "string")
    return error.digest;
  return undefined;
}

/**
 * Replaces the root layout when it (or anything above the other error boundaries) fails, so it
 * brings its own document, fonts, styles and theme bootstrap.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = digestOf(error);
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable} ${instrumentSerif.variable} ${instrumentSerifExt.variable}`}
    >
      <head>
        <title>Something went wrong · Indexator</title>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="antialiased">
        <StatusScreen
          eyebrow="Error"
          title="Indexator could not load."
          body="An unexpected problem stopped the app from starting. Try again in a moment."
          actions={
            <>
              <Button leadingIcon={<RotateCw />} onClick={() => retry()}>
                Try again
              </Button>
              {/* A full document load on purpose: the router itself may be what failed. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/" className={buttonVariants({ variant: "outline" })}>
                Go to Home
              </a>
            </>
          }
          footnote={digest ? `Reference: ${digest}` : undefined}
        />
      </body>
    </html>
  );
}
