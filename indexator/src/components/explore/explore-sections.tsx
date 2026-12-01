import Link from "next/link";
import { Plus, TrendingUp } from "lucide-react";

import {
  authHref,
  IndexCard,
  IndexCardSkeleton,
  IndexRankListSkeleton,
  includesBacktest,
} from "@/components/index";
import { Button, Disclaimer, EmptyState, Skeleton } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { getIndexDetail, listIndexCards } from "@/lib/indices";
import type { IndexListSort } from "@/lib/indices/types";
import { getSearchSuggestions } from "@/lib/search";

import { BROWSE_PERIODS, browseHref, DEFAULT_RANKING_PERIOD } from "./browse-params";
import { CategoryTiles } from "./category-tiles";
import { DiscoveryCarousel, DiscoveryGrid, DiscoveryGridSkeleton } from "./discovery-card";
import { PeriodRanking } from "./explore-controls";
import { TopPerformingList } from "./top-performing-list";

const CAROUSEL_SIZE = 8;

/** Guests go through sign-up first, then straight on to the builder. */
function createHref(signedIn: boolean): string {
  return signedIn ? "/create" : authHref("/sign-up", "/create");
}

function NothingYet({ title, signedIn }: { title: string; signedIn: boolean }) {
  return (
    <EmptyState
      framed
      size="sm"
      icon={<TrendingUp aria-hidden />}
      title={title}
      body="Publish an index of your own and it can appear here."
      action={
        <Button asChild size="sm" leadingIcon={<Plus aria-hidden />}>
          <Link href={createHref(signedIn)}>Create an index</Link>
        </Button>
      }
    />
  );
}

/** A sideways row of cards for one sort (Trending, Most followed, Recently created). */
export async function IndexCarouselSection({
  sort,
  label,
}: {
  sort: Exclude<IndexListSort, "relevance" | "performance">;
  label: string;
}) {
  const viewer = await getViewer();
  const { items } = await listIndexCards({ sort, limit: CAROUSEL_SIZE }, viewer);
  return (
    <DiscoveryCarousel
      items={items}
      signedIn={viewer !== null}
      aria-label={label}
      empty={<NothingYet title={`No ${label.toLowerCase()} yet`} signedIn={viewer !== null} />}
    />
  );
}

/** Editor's picks: the first as a feature card with its thesis, the next three as cards. */
export async function EditorsPicksSection() {
  const viewer = await getViewer();
  const { items } = await listIndexCards({ isEditorPick: true, limit: 4 }, viewer);
  if (items.length === 0)
    return <NothingYet title="No editor's picks yet" signedIn={viewer !== null} />;
  const [lead, ...rest] = items;
  const detail = await getIndexDetail(lead.slug, viewer);
  const signedIn = viewer !== null;
  return (
    <div className="flex flex-col gap-4">
      <IndexCard
        index={lead}
        variant="feature"
        signedIn={signedIn}
        excerpt={detail?.thesis ?? null}
        eyebrow={<span className="eyebrow">Editor&apos;s pick</span>}
        headingLevel="h3"
      />
      {rest.length ? <DiscoveryGrid items={rest} signedIn={signedIn} /> : null}
    </div>
  );
}

export function EditorsPicksSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <IndexCardSkeleton variant="feature" />
      <DiscoveryGridSkeleton count={3} />
    </div>
  );
}

/** "Top performing" over the period in `?period=` (default 1Y), with its period control. */
export async function TopPerformingSection({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = (await searchParams).period;
  const requested = Array.isArray(raw) ? raw[0] : raw;
  const period = BROWSE_PERIODS.find((key) => key === requested) ?? DEFAULT_RANKING_PERIOD;
  const viewer = await getViewer();
  const { items } = await listIndexCards({ sort: "performance", period, limit: 5 }, viewer);
  const backtest = items.some((item) => includesBacktest(item));
  return (
    <PeriodRanking value={period}>
      <div className="flex flex-col gap-3">
        {items.length ? (
          <TopPerformingList items={items} period={period} />
        ) : (
          <NothingYet title="No track records to rank yet" signedIn={viewer !== null} />
        )}
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          {backtest ? <Disclaimer preset="backtest" className="max-w-xl" /> : <span />}
          <Link
            href={browseHref({ sort: "performance", period })}
            className="link text-sm whitespace-nowrap"
          >
            See the full ranking
          </Link>
        </div>
      </div>
    </PeriodRanking>
  );
}

export function TopPerformingSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-9 w-72 max-w-full rounded-lg" />
      <IndexRankListSkeleton count={5} />
    </div>
  );
}

/** The 13 categories with their public index counts. */
export async function CategoriesSection() {
  const { categories } = await getSearchSuggestions(null, { scope: "categories", limit: 20 });
  return (
    <CategoryTiles
      counts={new Map(categories.map((category) => [category.slug, category.indexCount]))}
    />
  );
}
