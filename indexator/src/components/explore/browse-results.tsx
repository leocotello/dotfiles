"use client";

import { useState, useTransition } from "react";

import { LoadMore } from "@/components/ui";
import type { IndexCardData } from "@/lib/indices/types";

import { loadMoreIndicesAction } from "./actions";
import { DiscoveryGrid } from "./discovery-card";

export interface BrowseResultsProps {
  /** First page, rendered by the server. */
  items: IndexCardData[];
  nextCursor: string | null;
  /** The list's search params (what the server parsed), for the next pages. */
  search: string;
  total: number;
  signedIn: boolean;
}

/**
 * A browse list that grows in place: "Load more" appends the next page under the cards already
 * shown, so the scroll position stays where it is. Give it `key={search}` so a new filter starts
 * from page one.
 */
export function BrowseResults({ items, nextCursor, search, total, signedIn }: BrowseResultsProps) {
  const [firstPage, setFirstPage] = useState(items);
  const [more, setMore] = useState<IndexCardData[]>([]);
  const [cursor, setCursor] = useState(nextCursor);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // A refresh after follow / save re-renders the first page with new viewer state: adopt it.
  if (items !== firstPage) {
    setFirstPage(items);
    if (more.length === 0) setCursor(nextCursor);
  }

  const seen = new Set(firstPage.map((item) => item.id));
  const shown = [...firstPage, ...more.filter((item) => !seen.has(item.id))];

  function loadMore() {
    if (!cursor) return;
    setError(null);
    startTransition(async () => {
      const result = await loadMoreIndicesAction({ search, cursor });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMore((previous) => [...previous, ...result.items]);
      setCursor(result.nextCursor);
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <DiscoveryGrid items={shown} signedIn={signedIn} />
      {cursor ? (
        <LoadMore shown={shown.length} total={total} loading={pending} onClick={loadMore} />
      ) : null}
      {error ? (
        <p role="alert" className="text-loss text-center text-sm">
          {error} Try again in a moment.
        </p>
      ) : null}
    </div>
  );
}
