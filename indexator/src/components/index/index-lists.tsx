import { LayoutGrid } from "lucide-react";

import { Sparkline } from "@/components/charts";
import { CardLink, Delta, EmptyState, HorizontalScroller, Skeleton } from "@/components/ui";
import type { IndexCardData } from "@/lib/indices/types";
import { cn } from "@/lib/utils/cn";

import { asOfLabel, IndexCard, IndexCardSkeleton } from "./index-card";
import { IndexCover } from "./index-cover";
import { IndexDataBadges } from "./index-badges";
import { indexHref } from "./links";

interface ListProps {
  items: readonly IndexCardData[];
  signedIn?: boolean;
  /** Shown instead of the list when `items` is empty. Defaults to a neutral empty state. */
  empty?: React.ReactNode;
  className?: string;
}

function DefaultEmpty() {
  return (
    <EmptyState
      framed
      size="sm"
      icon={<LayoutGrid aria-hidden />}
      title="No indices here yet"
      body="When there is something to show, it will appear here."
    />
  );
}

/** Responsive grid of default cards: 1 column on phones, 2 from `sm`, 3 from `xl`. */
export function IndexGrid({ items, signedIn, empty, className }: ListProps) {
  if (items.length === 0) return <>{empty ?? <DefaultEmpty />}</>;
  return (
    <ul className={cn("grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3", className)}>
      {items.map((index) => (
        <li key={index.id} className="min-w-0">
          <IndexCard index={index} signedIn={signedIn} />
        </li>
      ))}
    </ul>
  );
}

export function IndexGridSkeleton({
  count = 6,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <ul aria-busy className={cn("grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3", className)}>
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>
          <IndexCardSkeleton />
        </li>
      ))}
    </ul>
  );
}

const CAROUSEL_ITEM = "w-[min(18rem,82vw)] sm:w-80";

/** One row of default cards that scrolls sideways with snap points. */
export function IndexCarousel({
  items,
  signedIn,
  empty,
  className,
  "aria-label": ariaLabel,
  bleed = false,
}: ListProps & { "aria-label": string; bleed?: boolean }) {
  if (items.length === 0) return <>{empty ?? <DefaultEmpty />}</>;
  return (
    <HorizontalScroller
      aria-label={ariaLabel}
      bleed={bleed}
      className={className}
      trackClassName="items-stretch"
    >
      {items.map((index) => (
        <div key={index.id} className={CAROUSEL_ITEM}>
          <IndexCard index={index} signedIn={signedIn} />
        </div>
      ))}
    </HorizontalScroller>
  );
}

export function IndexCarouselSkeleton({
  count = 4,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div aria-busy className={cn("flex gap-4 overflow-hidden py-1", className)}>
      {Array.from({ length: count }, (_, i) => (
        <IndexCardSkeleton key={i} className={cn("shrink-0", CAROUSEL_ITEM)} />
      ))}
    </div>
  );
}

/**
 * Ranked rows ("top performing"): rank, cover, name, creator, sparkline and the period return.
 * The caption above the list carries the return type and the demo / backtest context.
 */
export function IndexRankList({
  items,
  empty,
  startRank = 1,
  headingLevel = "h3",
  className,
}: Omit<ListProps, "signedIn"> & { startRank?: number; headingLevel?: "h3" | "h4" }) {
  if (items.length === 0) return <>{empty ?? <DefaultEmpty />}</>;
  const Heading = headingLevel;
  const period = items.find((item) => item.stats)?.stats?.period;
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-xs text-ink-tertiary">
          {period ? `${period} return` : "Return"} · total return
        </p>
        <IndexDataBadges index={items[0]} withReturnType={false} />
      </div>
      <ol className="divide-y divide-line rounded-xl border border-line bg-surface">
        {items.map((index, i) => (
          <li
            key={index.id}
            data-index-color={index.color}
            className="relative flex min-w-0 items-center gap-3 px-3 py-3 transition-colors duration-fast first:rounded-t-xl last:rounded-b-xl hover:bg-sunken has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-focus sm:px-4"
          >
            <span className="w-6 shrink-0 text-right text-sm text-ink-tertiary tabular-nums">
              {startRank + i}
            </span>
            <IndexCover icon={index.icon} color={index.color} size="sm" />
            <div className="min-w-0 flex-1">
              <Heading className="truncate text-base font-medium text-ink">
                <CardLink href={indexHref(index)} className="after:rounded-none">
                  {index.name}
                </CardLink>
              </Heading>
              <p className="truncate text-xs text-ink-tertiary">
                {index.creator.displayName} · {index.currency}
              </p>
            </div>
            {index.stats ? (
              <>
                <Sparkline
                  values={index.sparkline}
                  width={72}
                  height={24}
                  decorative
                  className="hidden w-18 shrink-0 sm:block"
                />
                <span
                  title={asOfLabel(index.stats)}
                  className="flex min-w-20 shrink-0 flex-col items-end"
                >
                  <Delta value={index.stats.periodReturn} suffix={index.stats.period} size="sm" />
                  <Delta value={index.stats.change1d} suffix="1D" size="xs" />
                  <span className="sr-only">{asOfLabel(index.stats)}</span>
                </span>
              </>
            ) : (
              <span className="shrink-0 text-xs text-ink-tertiary">No track record yet</span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function IndexRankListSkeleton({
  count = 5,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div
      aria-busy
      className={cn("divide-y divide-line rounded-xl border border-line bg-surface", className)}
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="h-4 w-4" />
          <Skeleton className="size-8 rounded-md" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="h-4 w-14" />
        </div>
      ))}
    </div>
  );
}
