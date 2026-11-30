import type { IndexCardData } from "@/lib/indices/types";

/** The sections of `/library`, in tab order. `created` is the default (no `?tab=`). */
export const LIBRARY_TABS = [
  "created",
  "private",
  "drafts",
  "following",
  "saved",
  "collections",
] as const;
export type LibraryTab = (typeof LIBRARY_TABS)[number];

export const LIBRARY_TAB_LABELS: Record<LibraryTab, string> = {
  created: "Created",
  private: "Private",
  drafts: "Drafts",
  following: "Following",
  saved: "Saved",
  collections: "Collections",
};

export const LIBRARY_SORTS = ["recent", "name", "performance", "followers"] as const;
export type LibrarySort = (typeof LIBRARY_SORTS)[number];

export const LIBRARY_SORT_LABELS: Record<LibrarySort, string> = {
  recent: "Most recent",
  name: "Name (A–Z)",
  performance: "1-year return",
  followers: "Most followed",
};

/** Which sorts make sense per tab: drafts have no figures or followers; collections are not cards. */
export function sortsFor(tab: LibraryTab): readonly LibrarySort[] {
  if (tab === "collections") return [];
  if (tab === "drafts") return ["recent", "name"];
  return LIBRARY_SORTS;
}

type Params = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export interface LibraryParams {
  tab: LibraryTab;
  sort: LibrarySort;
  cursor: string | null;
}

/** Reads `?tab=&sort=&cursor=`; anything unknown falls back to the defaults. */
export function parseLibraryParams(params: Params): LibraryParams {
  const tabValue = first(params.tab);
  const tab = (LIBRARY_TABS as readonly string[]).includes(tabValue ?? "")
    ? (tabValue as LibraryTab)
    : "created";
  const sortValue = first(params.sort);
  const sort = (sortsFor(tab) as readonly string[]).includes(sortValue ?? "")
    ? (sortValue as LibrarySort)
    : "recent";
  const cursor = first(params.cursor)?.trim() || null;
  return { tab, sort, cursor };
}

/** The address of a library tab, keeping a non-default sort and dropping everything else. */
export function libraryHref(tab: LibraryTab, extra: { sort?: LibrarySort; cursor?: string } = {}) {
  const query = new URLSearchParams();
  if (tab !== "created") query.set("tab", tab);
  if (extra.sort && extra.sort !== "recent") query.set("sort", extra.sort);
  if (extra.cursor) query.set("cursor", extra.cursor);
  const search = query.toString();
  return search ? `/library?${search}` : "/library";
}

const byName = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/**
 * Orders one page of cards. `recent` keeps the server order (newest first). Missing figures sort
 * last, so an index without a track record never ranks above one with a real return.
 */
export function sortCards(items: readonly IndexCardData[], sort: LibrarySort): IndexCardData[] {
  const copy = [...items];
  switch (sort) {
    case "recent":
      return copy;
    case "name":
      return copy.sort((a, b) => byName.compare(a.name, b.name));
    case "followers":
      return copy.sort(
        (a, b) => b.followersCount - a.followersCount || byName.compare(a.name, b.name),
      );
    case "performance":
      return copy.sort((a, b) => {
        const left = a.stats?.ret1y ?? null;
        const right = b.stats?.ret1y ?? null;
        if (left === null && right === null) return byName.compare(a.name, b.name);
        if (left === null) return 1;
        if (right === null) return -1;
        return right - left;
      });
  }
}

/** Moves the item at `from` by `step` places; out-of-range moves return the list unchanged. */
export function moveItem<T>(list: readonly T[], from: number, step: -1 | 1): T[] {
  const to = from + step;
  if (from < 0 || from >= list.length || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
