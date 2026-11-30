import "server-only";

import { cache } from "react";

import { listIndexCards } from "@/lib/indices";
import type { IndexCardData, Viewer } from "@/lib/indices/types";
import { getIndexOfTheDay } from "@/lib/social";
import type { IndexOfTheDay } from "@/lib/social/types";
import { todayISO } from "@/lib/utils/dates";

/*
 * Reads shared by several independently streamed sections of the home page. `cache` dedupes them
 * within one request, so e.g. the hero and the Index of the Day section agree on today's pick.
 * Keyed by the viewer's id (a string), never by an object.
 */

function viewerOf(viewerId: string | null): Viewer {
  return viewerId ? { id: viewerId } : null;
}

/** Today's (UTC) Index of the Day as `viewerId` may see it. Runs after a request-time read. */
export const loadIndexOfTheDay = cache(
  (viewerId: string | null): Promise<IndexOfTheDay | null> =>
    getIndexOfTheDay(todayISO(new Date()), viewerOf(viewerId)),
);

/** Editor's picks, most engaged first. */
export const loadEditorPicks = cache(
  async (viewerId: string | null): Promise<IndexCardData[]> =>
    (await listIndexCards({ isEditorPick: true, sort: "trending", limit: 8 }, viewerOf(viewerId)))
      .items,
);

/** This week's trending public indices. */
export const loadTrending = cache(
  async (viewerId: string | null): Promise<IndexCardData[]> =>
    (await listIndexCards({ sort: "trending", limit: 10 }, viewerOf(viewerId))).items,
);

/**
 * The live example in the guest hero: the most engaged editor's pick that is not today's Index of
 * the Day (so the page does not feature the same index twice), else the top trending index.
 */
export const loadHeroExample = cache(async (): Promise<IndexCardData | null> => {
  const [pick, picks, trending] = await Promise.all([
    loadIndexOfTheDay(null),
    loadEditorPicks(null),
    loadTrending(null),
  ]);
  const featuredId = pick?.index.id;
  return (
    picks.find((index) => index.id !== featuredId && index.stats !== null) ??
    trending.find((index) => index.id !== featuredId) ??
    null
  );
});
