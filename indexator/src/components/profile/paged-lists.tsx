"use client";

import { useState, useTransition } from "react";

import { AsOfNote } from "@/components/explore/as-of-note";
import { IndexGrid } from "@/components/index";
import { UserListItem } from "@/components/social";
import { LoadMore, toast } from "@/components/ui";
import type { IndexCardData } from "@/lib/indices/types";
import type { ProfileListUser } from "@/lib/social/types";

import { loadProfileIndicesAction, loadProfilePeopleAction } from "./actions";

interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/**
 * The first page comes from the server (and is re-rendered by `refresh()` after a follow); later
 * pages are appended here. Items already on the first page are skipped when a later page repeats them.
 */
function usePaged<T extends { id: string }>(
  first: Page<T>,
  load: (cursor: string) => Promise<Page<T> | null>,
) {
  const [more, setMore] = useState<{ after: string | null; items: T[]; next: string | null }>({
    after: null,
    items: [],
    next: null,
  });
  const [pending, startTransition] = useTransition();
  // Appended pages belong to the first page they continued; a new first page starts over.
  const appended = more.after === first.nextCursor && first.nextCursor !== null ? more : null;
  const cursor = appended ? appended.next : first.nextCursor;
  const seen = new Set(first.items.map((item) => item.id));
  const items = [...first.items, ...(appended?.items.filter((item) => !seen.has(item.id)) ?? [])];

  function loadMore() {
    if (!cursor) return;
    startTransition(async () => {
      const page = await load(cursor).catch(() => null);
      if (!page) {
        toast.error("We could not load more right now. Please try again.");
        return;
      }
      setMore({
        after: first.nextCursor,
        items: [...(appended?.items ?? []), ...page.items],
        next: page.nextCursor,
      });
    });
  }

  return { items, hasMore: cursor !== null, pending, loadMore };
}

export function PagedPeople({
  username,
  kind,
  first,
  signedIn,
}: {
  username: string;
  kind: "followers" | "following";
  first: Page<ProfileListUser>;
  signedIn: boolean;
}) {
  const list = usePaged(first, (cursor) => loadProfilePeopleAction({ username, kind, cursor }));
  return (
    <div className="flex flex-col gap-6">
      <ul className="flex flex-col divide-y divide-line" aria-busy={list.pending}>
        {list.items.map((user) => (
          <li key={user.id}>
            <UserListItem user={user} signedIn={signedIn} />
          </li>
        ))}
      </ul>
      {list.hasMore ? <LoadMore loading={list.pending} onClick={list.loadMore} /> : null}
    </div>
  );
}

export function PagedIndices({
  username,
  kind,
  first,
  signedIn,
}: {
  username: string;
  kind: "indices" | "followed-indices";
  first: Page<IndexCardData>;
  signedIn: boolean;
}) {
  const list = usePaged(first, (cursor) => loadProfileIndicesAction({ username, kind, cursor }));
  return (
    <div className="flex flex-col gap-6" aria-busy={list.pending}>
      <div className="flex flex-col gap-3">
        <AsOfNote items={list.items} />
        <IndexGrid items={list.items} signedIn={signedIn} />
      </div>
      {list.hasMore ? <LoadMore loading={list.pending} onClick={list.loadMore} /> : null}
    </div>
  );
}
