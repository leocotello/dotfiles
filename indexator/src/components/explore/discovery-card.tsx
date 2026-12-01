import { LayoutGrid, Share2 } from "lucide-react";

import { Sparkline } from "@/components/charts";
import {
  CardReturns,
  IndexCover,
  IndexDataBadges,
  IndexStatusBadges,
  indexHref,
  ShareDialog,
} from "@/components/index";
import { CreatorChip, FollowIndexButton, SaveButton } from "@/components/social";
import {
  Card,
  CardLink,
  EmptyState,
  HorizontalScroller,
  IconButton,
  Skeleton,
} from "@/components/ui";
import type { IndexCardData } from "@/lib/indices/types";
import { cn } from "@/lib/utils/cn";
import { formatCompactCount, formatIndexLevel, pluralize } from "@/lib/utils/format";

import { sinceLabel } from "./as-of";

const above = "relative z-10";

export interface DiscoveryCardProps {
  index: IndexCardData;
  signedIn: boolean;
  headingLevel?: "h3" | "h4";
  className?: string;
}

/**
 * The index card of the discovery pages: the kit's default card (cover, name, creator, tagline,
 * level, period return, one-year sparkline, demo / backtest / TR badges) with the actions people
 * expect while browsing — Save at the top, Follow and Share at the bottom — so an index can be
 * opened, followed, saved and shared without leaving the list.
 */
export function DiscoveryCard({
  index,
  signedIn,
  headingLevel = "h3",
  className,
}: DiscoveryCardProps) {
  const Heading = headingLevel;
  const { stats } = index;
  const actionable = index.status !== "draft";
  const since = stats?.period === "ALL" ? sinceLabel(index.effectiveStart) : null;
  return (
    <Card
      interactive
      padding="none"
      data-index-color={index.color}
      data-slot="discovery-card"
      className={cn("flex h-full min-w-0 flex-col", className)}
    >
      <div className="flex items-start gap-3 px-4 pt-4">
        <IndexCover icon={index.icon} color={index.color} size="md" />
        <div className="min-w-0 flex-1">
          <Heading className="line-clamp-2 display-xs break-words text-ink">
            <CardLink href={indexHref(index)}>{index.name}</CardLink>
          </Heading>
          <CreatorChip
            creator={index.creator}
            size="xs"
            prefix="by"
            className={cn(above, "mt-1")}
          />
        </div>
        {actionable ? (
          <SaveButton
            indexId={index.id}
            saved={index.viewer.saved}
            signedIn={signedIn}
            size="sm"
            className={cn(above, "-mt-1 -mr-1")}
          />
        ) : null}
      </div>

      {index.tagline ? (
        <p className="mt-3 line-clamp-2 px-4 text-sm text-pretty text-ink-secondary">
          {index.tagline}
        </p>
      ) : null}
      <IndexStatusBadges index={index} className={cn(above, "mt-3 px-4")} />
      <div aria-hidden className="min-h-4 flex-1" />

      <div className="flex flex-col gap-2 border-t border-line px-4 pt-3 pb-3">
        {stats ? (
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-lg leading-tight font-medium text-ink tabular-nums">
                {formatIndexLevel(stats.value)}{" "}
                <span className="text-xs font-normal text-ink-tertiary">{index.currency}</span>
              </p>
              <CardReturns stats={stats} />
              {since ? <p className="text-xs text-ink-tertiary">{since}</p> : null}
            </div>
            <Sparkline
              values={index.sparkline}
              width={96}
              height={32}
              periodLabel="the last year"
              className="w-24 shrink-0"
            />
          </div>
        ) : (
          <p className="py-2 text-sm text-ink-tertiary">No track record yet</p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-ink-tertiary">
            <span>{pluralize(index.constituentsCount, "company", "companies")}</span>
            <span aria-hidden>·</span>
            <span>
              {formatCompactCount(index.followersCount)}{" "}
              {index.followersCount === 1 ? "follower" : "followers"}
            </span>
          </p>
          <IndexDataBadges index={index} withReturnType={stats !== null} className={above} />
        </div>
      </div>

      {actionable ? (
        <div className={cn(above, "flex items-center gap-2 border-t border-line px-4 py-2.5")}>
          <FollowIndexButton
            indexId={index.id}
            following={index.viewer.following}
            followersCount={index.followersCount}
            isOwner={index.viewer.isOwner}
            signedIn={signedIn}
            size="sm"
          />
          <ShareDialog
            index={index}
            trigger={
              <IconButton
                aria-label={`Share ${index.name}`}
                variant="ghost"
                size="sm"
                className="ml-auto"
              >
                <Share2 aria-hidden />
              </IconButton>
            }
          />
        </div>
      ) : null}
    </Card>
  );
}

/** Placeholder with the footprint of a `DiscoveryCard`. */
export function DiscoveryCardSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("flex h-full flex-col rounded-xl border border-line bg-surface", className)}
    >
      <div className="flex items-start gap-3 px-4 pt-4">
        <Skeleton className="size-11 rounded-lg" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-1.5 px-4">
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-4/5" />
      </div>
      <div className="mt-4 flex flex-col gap-2 border-t border-line px-4 pt-3 pb-3">
        <div className="flex items-end justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-3.5 w-14" />
          </div>
          <Skeleton className="h-8 w-24" />
        </div>
        <Skeleton className="h-4 w-1/2" />
      </div>
      <div className="flex items-center justify-between border-t border-line px-4 py-2.5">
        <Skeleton className="h-8 w-20" />
        <Skeleton className="size-8" />
      </div>
    </div>
  );
}

function DefaultEmpty() {
  return (
    <EmptyState
      framed
      size="sm"
      icon={<LayoutGrid aria-hidden />}
      title="No indices here yet"
      body="When the community publishes indices that fit, they will appear here."
    />
  );
}

const GRID = "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3";

interface ListProps {
  items: readonly IndexCardData[];
  signedIn: boolean;
  empty?: React.ReactNode;
  className?: string;
}

/** Responsive grid of discovery cards: 1 column on phones, 2 from `sm`, 3 from `xl`. */
export function DiscoveryGrid({ items, signedIn, empty, className }: ListProps) {
  if (items.length === 0) return <>{empty ?? <DefaultEmpty />}</>;
  return (
    <ul className={cn(GRID, className)}>
      {items.map((index) => (
        <li key={index.id} className="min-w-0">
          <DiscoveryCard index={index} signedIn={signedIn} />
        </li>
      ))}
    </ul>
  );
}

export function DiscoveryGridSkeleton({
  count = 6,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div role="status" className={cn(GRID, className)}>
      <span className="sr-only">Loading indices</span>
      {Array.from({ length: count }, (_, i) => (
        <DiscoveryCardSkeleton key={i} />
      ))}
    </div>
  );
}

const CAROUSEL_ITEM = "w-[min(18rem,82vw)] sm:w-80";

/** One row of discovery cards that scrolls sideways with snap points. */
export function DiscoveryCarousel({
  items,
  signedIn,
  empty,
  className,
  "aria-label": ariaLabel,
}: ListProps & { "aria-label": string }) {
  if (items.length === 0) return <>{empty ?? <DefaultEmpty />}</>;
  return (
    <HorizontalScroller aria-label={ariaLabel} className={className} trackClassName="items-stretch">
      {items.map((index) => (
        <div key={index.id} className={CAROUSEL_ITEM}>
          <DiscoveryCard index={index} signedIn={signedIn} />
        </div>
      ))}
    </HorizontalScroller>
  );
}

export function DiscoveryCarouselSkeleton({
  count = 4,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div role="status" className={cn("flex gap-4 overflow-hidden py-1", className)}>
      <span className="sr-only">Loading indices</span>
      {Array.from({ length: count }, (_, i) => (
        <DiscoveryCardSkeleton key={i} className={cn("shrink-0", CAROUSEL_ITEM)} />
      ))}
    </div>
  );
}
