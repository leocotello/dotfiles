import { Share2 } from "lucide-react";

import { Sparkline } from "@/components/charts";
import { FollowIndexButton, LikeButton } from "@/components/social/engagement-buttons";
import { CreatorChip } from "@/components/social/people";
import { SaveButton } from "@/components/social/save-button";
import { Button, Card, CardLink, Delta, Skeleton } from "@/components/ui";
import { categoryName } from "@/lib/domain/categories";
import type { IndexCardData, IndexCardStats } from "@/lib/indices/types";
import { cn } from "@/lib/utils/cn";
import { formatCompactCount, formatDate, formatIndexLevel, pluralize } from "@/lib/utils/format";

import { IndexCover } from "./index-cover";
import { IndexDataBadges, IndexStatusBadges } from "./index-badges";
import { indexHref } from "./links";
import { ShareDialog } from "./share-dialog";

export type IndexCardVariant = "default" | "compact" | "feature";

export interface IndexCardProps {
  index: IndexCardData;
  variant?: IndexCardVariant;
  /**
   * Whether the viewer is signed in. `false` makes the engagement buttons open the sign-in
   * prompt; leave it out only where it is truly unknown.
   */
  signedIn?: boolean;
  /** Show Save (default) / Follow, Like, Save, Share (feature). Drafts never show actions. */
  actions?: boolean;
  /** Feature only: a few lines of thesis or blurb under the tagline. */
  excerpt?: string | null;
  /** Feature only: replaces the category eyebrow (e.g. "Index of the Day · Nov 30"). */
  eyebrow?: React.ReactNode;
  /** Heading level of the name (default h3). */
  headingLevel?: "h2" | "h3" | "h4";
  className?: string;
}

/**
 * The face of an index. The whole card is one link (`/i/<slug>`, or the builder for a draft);
 * the creator, data badges and action buttons sit above it and do not navigate.
 *
 * - `default`: grid card with cover, serif name, tagline, creator, level, period return,
 *   sparkline, constituents, followers and badges.
 * - `compact`: one dense row for lists and search results.
 * - `feature`: large editorial card with an excerpt, for Home and Index of the Day.
 *
 * Figures are total return; the demo / backtest context is always on the card. Without a track
 * record it says so instead of showing numbers.
 */
export function IndexCard({ variant = "default", ...props }: IndexCardProps) {
  if (variant === "compact") return <CompactCard {...props} />;
  if (variant === "feature") return <FeatureCard {...props} />;
  return <DefaultCard {...props} />;
}

const above = "relative z-10";

function NoTrackRecord({ className }: { className?: string }) {
  return <p className={cn("text-sm text-ink-tertiary", className)}>No track record yet</p>;
}

function canAct(index: IndexCardData, actions: boolean | undefined): boolean {
  return actions !== false && index.status !== "draft";
}

/** "As of Nov 27, 2026": the date the card's figures refer to. */
export function asOfLabel(stats: IndexCardStats): string {
  return `As of ${formatDate(stats.asOf, "medium")}`;
}

/** The index level with its currency, so indices in different currencies can sit side by side. */
function Level({
  index,
  stats,
  className,
}: {
  index: IndexCardData;
  stats: IndexCardStats;
  className?: string;
}) {
  return (
    <p className={cn("leading-tight font-medium text-ink tabular-nums", className)}>
      {formatIndexLevel(stats.value)}{" "}
      <span className="text-xs font-normal text-ink-tertiary">{index.currency}</span>
    </p>
  );
}

/**
 * The period return and the 1-day change, both total return (one figure when the period is the
 * day itself). The as-of date is in the accessible text and the hover title.
 */
export function CardReturns({
  stats,
  pill = false,
  className,
}: {
  stats: IndexCardStats;
  pill?: boolean;
  className?: string;
}) {
  const asOf = asOfLabel(stats);
  return (
    <span title={asOf} className={cn("flex flex-wrap items-center gap-x-2.5 gap-y-0.5", className)}>
      <Delta
        value={stats.periodReturn}
        suffix={stats.period}
        size="sm"
        variant={pill ? "pill" : "text"}
      />
      {stats.period === "1D" ? null : (
        <Delta value={stats.change1d} suffix="1D" size="sm" variant={pill ? "pill" : "text"} />
      )}
      <span className="sr-only">{asOf}</span>
    </span>
  );
}

function MetaLine({ index, className }: { index: IndexCardData; className?: string }) {
  return (
    <p className={cn("flex flex-wrap items-center gap-x-1.5 text-xs text-ink-tertiary", className)}>
      <span>{pluralize(index.constituentsCount, "company", "companies")}</span>
      <span aria-hidden>·</span>
      <span>
        {formatCompactCount(index.followersCount)}{" "}
        {index.followersCount === 1 ? "follower" : "followers"}
      </span>
    </p>
  );
}

function DefaultCard({ index, signedIn, actions, headingLevel = "h3", className }: IndexCardProps) {
  const Heading = headingLevel;
  const { stats } = index;
  return (
    <Card
      interactive
      padding="none"
      data-index-color={index.color}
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
        {canAct(index, actions) ? (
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
      <div className="flex flex-col gap-2 border-t border-line px-4 pt-3 pb-4">
        {stats ? (
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <Level index={index} stats={stats} className="text-lg" />
              <CardReturns stats={stats} />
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
          <NoTrackRecord className="py-2" />
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <MetaLine index={index} />
          <IndexDataBadges index={index} withReturnType={stats !== null} className={above} />
        </div>
      </div>
    </Card>
  );
}

function CompactCard({ index, headingLevel = "h3", className }: IndexCardProps) {
  const Heading = headingLevel;
  const { stats } = index;
  return (
    <Card
      interactive
      padding="none"
      data-index-color={index.color}
      className={cn("flex min-w-0 items-center gap-3 px-3 py-2.5", className)}
    >
      <IndexCover icon={index.icon} color={index.color} size="sm" />
      <div className="min-w-0 flex-1">
        <Heading className="truncate text-base font-medium text-ink">
          <CardLink href={indexHref(index)}>{index.name}</CardLink>
        </Heading>
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-ink-tertiary">
          <span className="truncate">
            {index.creator.displayName} ·{" "}
            {pluralize(index.constituentsCount, "company", "companies")}
          </span>
          {index.status === "draft" ? (
            <span className="shrink-0 font-medium text-warning">Draft</span>
          ) : index.visibility === "private" ? (
            <span className="shrink-0 font-medium">Private</span>
          ) : null}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {stats ? (
          <>
            <CardReturns stats={stats} className="flex-col items-end gap-y-0" />
            <span className="flex items-center gap-1.5">
              <span className="text-xs text-ink-tertiary">{index.currency}</span>
              <IndexDataBadges index={index} withReturnType={false} className={above} />
            </span>
          </>
        ) : (
          <span className="text-xs text-ink-tertiary">No track record yet</span>
        )}
      </div>
    </Card>
  );
}

function FeatureCard({
  index,
  signedIn,
  actions,
  excerpt,
  eyebrow,
  headingLevel = "h2",
  className,
}: IndexCardProps) {
  const Heading = headingLevel;
  const { stats } = index;
  const act = canAct(index, actions);
  return (
    <Card
      interactive
      padding="none"
      data-index-color={index.color}
      className={cn("flex min-w-0 flex-col overflow-hidden", className)}
    >
      <div aria-hidden className="h-1.5 bg-ix" />
      <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-10">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center gap-3">
            <IndexCover icon={index.icon} color={index.color} size="lg" />
            <div className="min-w-0 text-sm text-ink-tertiary">
              {eyebrow ?? <span className="eyebrow">{categoryName(index.category)}</span>}
            </div>
          </div>
          <Heading className="display-md text-balance break-words text-ink">
            <CardLink href={indexHref(index)}>{index.name}</CardLink>
          </Heading>
          {index.tagline ? (
            <p className="text-lg text-pretty text-ink-secondary">{index.tagline}</p>
          ) : null}
          {excerpt ? (
            <p className="line-clamp-3 text-base text-pretty text-ink-secondary">{excerpt}</p>
          ) : null}
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
            <CreatorChip creator={index.creator} size="sm" prefix="by" className={above} />
            <IndexStatusBadges index={index} className={above} />
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-sunken/60 p-4 lg:self-start">
          {stats ? (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <Level index={index} stats={stats} className="text-2xl" />
                <CardReturns stats={stats} pill />
              </div>
              <Sparkline
                values={index.sparkline}
                width={288}
                height={72}
                periodLabel="the last year"
                className="w-full"
              />
              <p className="text-xs text-ink-tertiary">Index level, total return · last year</p>
            </>
          ) : (
            <NoTrackRecord className="py-6 text-center" />
          )}
          <IndexDataBadges
            index={index}
            short={false}
            withReturnType={stats !== null}
            className={above}
          />
          <MetaLine index={index} />
        </div>
      </div>
      {act ? (
        <div
          className={cn(
            above,
            "flex flex-wrap items-center gap-2 border-t border-line px-5 py-3 sm:px-7",
          )}
        >
          <FollowIndexButton
            indexId={index.id}
            following={index.viewer.following}
            followersCount={index.followersCount}
            isOwner={index.viewer.isOwner}
            signedIn={signedIn}
            size="sm"
          />
          <LikeButton
            indexId={index.id}
            liked={index.viewer.liked}
            likesCount={index.likesCount}
            signedIn={signedIn}
            size="sm"
          />
          <SaveButton indexId={index.id} saved={index.viewer.saved} signedIn={signedIn} size="sm" />
          <ShareDialog
            index={index}
            trigger={
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<Share2 aria-hidden />}
                className="ml-auto"
              >
                Share
              </Button>
            }
          />
        </div>
      ) : null}
    </Card>
  );
}

/** Placeholder with the same footprint as each `IndexCard` variant. */
export function IndexCardSkeleton({
  variant = "default",
  className,
}: {
  variant?: IndexCardVariant;
  className?: string;
}) {
  if (variant === "compact") {
    return (
      <div
        aria-hidden
        className={cn(
          "flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5",
          className,
        )}
      >
        <Skeleton className="size-8 rounded-md" />
        <div className="flex flex-1 flex-col gap-1.5">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/3" />
        </div>
        <Skeleton className="h-4 w-14" />
      </div>
    );
  }
  if (variant === "feature") {
    return (
      <div
        aria-hidden
        className={cn("overflow-hidden rounded-xl border border-line bg-surface", className)}
      >
        <Skeleton className="h-1.5 rounded-none" />
        <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-10">
          <div className="flex flex-col gap-3">
            <Skeleton className="size-14 rounded-xl" />
            <Skeleton className="h-9 w-3/4" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-6 w-40" />
          </div>
          <Skeleton className="h-48 rounded-lg" />
        </div>
      </div>
    );
  }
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
      <div className="mt-4 flex items-end justify-between gap-3 border-t border-line px-4 pt-3 pb-4">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-3.5 w-14" />
        </div>
        <Skeleton className="h-8 w-24" />
      </div>
    </div>
  );
}
