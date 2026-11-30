"use client";

import { useSyncExternalStore } from "react";

import { CopyButton } from "@/components/ui";

const noSubscription = () => () => {};

/** Copies the absolute address of a public collection. */
export function ShareCollectionButton({ path }: { path: string }) {
  const origin = useSyncExternalStore(
    noSubscription,
    () => window.location.origin,
    () => "",
  );
  return <CopyButton value={`${origin}${path}`} label="Copy link" copiedLabel="Link copied" />;
}
