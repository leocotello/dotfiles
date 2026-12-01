import Link from "next/link";
import { Plus, SearchX } from "lucide-react";

import { authHref } from "@/components/index";
import { Button, Disclaimer, EmptyState, Skeleton } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import type { CategorySlug } from "@/lib/domain/categories";
import { countIndexCards, getIndexListFacets, listIndexCards } from "@/lib/indices";
import { parseIndexListParams } from "@/lib/indices/schemas";
import type { IndexListQuery, Viewer } from "@/lib/indices/types";
import { pluralize } from "@/lib/utils/format";

import { BrowseControls } from "./browse-controls";
import {
  activeFilters,
  BROWSE_PAGE_SIZE,
  BROWSE_PATH,
  browseHref,
  browseQuery,
  clearFilters,
  periodOf,
  sortOf,
  toSearchParams,
} from "./browse-params";
import { rankingCaption } from "./as-of";
import { AsOfNote } from "./as-of-note";
import { BrowseResults } from "./browse-results";
import { DiscoveryGridSkeleton } from "./discovery-card";

export type RawSearchParams = Record<string, string | string[] | undefined>;

export interface BrowseViewProps {
  searchParams: Promise<RawSearchParams>;
  /** Set on `/explore/<category>`: the list is that category, filters apply within it. */
  category?: CategorySlug;
}

/**
 * The filterable index list of `/explore/all` and `/explore/<category>` (reads the session and the
 * database: render it inside `<Suspense fallback={<BrowseViewSkeleton />}>`).
 */
export async function BrowseView({ searchParams, category }: BrowseViewProps) {
  const parsed = browseQuery(parseIndexListParams(await searchParams));
  // On a category page the category is the path, never a URL filter.
  const query: IndexListQuery = category ? { ...parsed, category: undefined } : parsed;
  const scoped = (q: IndexListQuery): IndexListQuery => (category ? { ...q, category } : q);
  const path = category ? `/explore/${category}` : BROWSE_PATH;

  const viewer = await getViewer();
  const [page, total, facets] = await Promise.all([
    listIndexCards({ ...scoped(query), scope: "public", limit: BROWSE_PAGE_SIZE }, viewer),
    countIndexCards(scoped(query), viewer),
    getIndexListFacets(),
  ]);
  const search = toSearchParams(scoped(query)).toString();

  return (
    <BrowseControls
      query={query}
      facets={facets}
      total={total}
      path={path}
      fixedCategory={Boolean(category)}
    >
      {page.items.length ? (
        <div className="flex flex-col gap-8">
          {sortOf(query) === "performance" ? (
            <p className="-mb-4 text-xs text-ink-tertiary">
              {rankingCaption(periodOf(query), page.items)}
            </p>
          ) : (
            <AsOfNote items={page.items} className="-mb-4" />
          )}
          <BrowseResults
            key={search}
            items={page.items}
            nextCursor={page.nextCursor}
            search={search}
            total={total}
            signedIn={viewer !== null}
          />
          <Disclaimer preset="backtest" withLink />
        </div>
      ) : (
        <NoResults query={query} scoped={scoped} path={path} viewer={viewer} />
      )}
    </BrowseControls>
  );
}

/** Empty result: name the filter whose removal brings back the most indices. */
async function NoResults({
  query,
  scoped,
  path,
  viewer,
}: {
  query: IndexListQuery;
  scoped: (query: IndexListQuery) => IndexListQuery;
  path: string;
  viewer: Viewer;
}) {
  const filters = activeFilters(query);
  if (filters.length === 0) {
    return (
      <EmptyState
        framed
        icon={<SearchX aria-hidden />}
        title="No indices here yet"
        body="Nobody has published an index in this category yet. Yours could be the first."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild leadingIcon={<Plus aria-hidden />}>
              <Link href={viewer ? "/create" : authHref("/sign-up", "/create")}>
                Create an index
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={BROWSE_PATH}>Browse all indices</Link>
            </Button>
          </div>
        }
      />
    );
  }

  const relaxed = await Promise.all(
    filters.map(async (filter) => ({
      filter,
      count: await countIndexCards(scoped(filter.without), viewer),
    })),
  );
  const best = relaxed.reduce<(typeof relaxed)[number] | null>(
    (top, entry) => (entry.count > (top?.count ?? 0) ? entry : top),
    null,
  );

  return (
    <EmptyState
      framed
      icon={<SearchX aria-hidden />}
      title="No indices match these filters"
      body={
        best
          ? `Removing “${best.filter.label}” would show ${pluralize(best.count, "index", "indices")}.`
          : "Try removing a few filters to widen the list."
      }
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {best ? (
            <Button asChild>
              <Link href={browseHref(best.filter.without, path)} scroll={false}>
                Remove “{best.filter.label}”
              </Link>
            </Button>
          ) : null}
          <Button asChild variant="outline">
            <Link href={browseHref(clearFilters(query), path)} scroll={false}>
              Clear all filters
            </Link>
          </Button>
        </div>
      }
    />
  );
}

export function BrowseViewSkeleton() {
  return (
    <div className="xl:grid xl:grid-cols-[15rem_minmax(0,1fr)] xl:items-start xl:gap-10">
      <div aria-hidden className="hidden flex-col gap-6 xl:flex">
        <Skeleton className="h-5 w-16" />
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 9 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-20 rounded-full" />
          ))}
        </div>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <div aria-hidden className="flex items-center gap-2">
          <Skeleton className="h-10 w-28 xl:hidden" />
          <Skeleton className="mr-auto h-4 w-20" />
          <Skeleton className="h-10 w-40" />
          <Skeleton className="h-10 w-24" />
        </div>
        <DiscoveryGridSkeleton count={6} />
      </div>
    </div>
  );
}
