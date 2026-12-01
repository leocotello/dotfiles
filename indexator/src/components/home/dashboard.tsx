import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, FilePenLine, Heart, LayoutGrid, Plus, Sparkles, Users } from "lucide-react";

import { AsOfNote } from "@/components/explore/as-of-note";
import {
  IndexCard,
  IndexCarousel,
  IndexCarouselSkeleton,
  IndexCover,
  IndexCardSkeleton,
  indexHref,
} from "@/components/index";
import { PageContainer, PageSection } from "@/components/layout/page";
import { formatRelativeTime, UserCard, type PersonData } from "@/components/social";
import {
  Avatar,
  Button,
  Card,
  DataBadge,
  Delta,
  Disclaimer,
  EmptyState,
  HorizontalScroller,
  SectionHeader,
  Skeleton,
  Stat,
  StatGroup,
} from "@/components/ui";
import type { SessionUser } from "@/lib/auth/types";
import {
  getFollowedIndices,
  getFollowedIndicesSummary,
  getUserIndices,
  listIndexCards,
} from "@/lib/indices";
import { getActivityFeed, getRecommendedIndices, isFollowingUser } from "@/lib/social";
import type { ActivityItem } from "@/lib/social/types";
import { formatCount, formatDate, pluralize } from "@/lib/utils/format";

import { loadTrending } from "./data";
import { dayPartOf } from "./day-part";
import { Greeting } from "./greeting";
import { MarketOverviewSection } from "./market-overview";
import { HomeSection, IndexOfTheDaySection, TrendingSection } from "./sections";
import { SectionBoundary } from "./section-boundary";

const CAROUSEL_ITEM = "w-[min(18rem,82vw)] sm:w-80";

/**
 * The face of `/` for a signed-in, onboarded user. Rendered after the session read, so the clock
 * read for the greeting happens at request time.
 */
export function Dashboard({ user }: { user: SessionUser }) {
  const viewerId = user.id;
  const firstName = user.displayName.trim().split(/\s+/)[0] || user.username;
  return (
    <PageContainer>
      <section aria-labelledby="home-welcome" className="flex flex-col gap-5">
        <div className="flex flex-col gap-2" id="home-welcome">
          <Greeting firstName={firstName} serverDayPart={dayPartOf(new Date().getUTCHours())} />
          <p className="text-base text-pretty text-ink-secondary">
            Here is how the ideas you follow are moving, and what is new on Indexator.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild leadingIcon={<Plus aria-hidden />}>
            <Link href="/create">Create an index</Link>
          </Button>
          <SectionBoundary what="your latest draft">
            <Suspense fallback={<Skeleton className="h-10 w-44 rounded-lg" />}>
              <ContinueDraft userId={viewerId} />
            </Suspense>
          </SectionBoundary>
        </div>
        <SectionBoundary what="your followed indices">
          <Suspense fallback={<FollowedSummarySkeleton />}>
            <FollowedSummary userId={viewerId} />
          </Suspense>
        </SectionBoundary>
      </section>

      {/* At lg the carousels stop bleeding to the page gutter: their right edge would run under the market column. */}
      <div className="flex flex-col gap-section lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr] lg:gap-x-8 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <YourIndices userId={viewerId} />
        <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <MarketOverviewSection className="lg:sticky lg:top-[calc(var(--topbar-h)+1.5rem)]" />
        </div>
        <div className="flex min-w-0 flex-col gap-section lg:col-start-1 lg:row-start-2 lg:[--gutter:0px]">
          <IndexOfTheDaySection viewerId={viewerId} />
          <RecommendedSection userId={viewerId} />
          <TrendingSection viewerId={viewerId} />
          <ActivitySection userId={viewerId} />
        </div>
      </div>
    </PageContainer>
  );
}

/* ------------------------------------ welcome ----------------------------------- */

async function ContinueDraft({ userId }: { userId: string }) {
  const { items } = await getUserIndices(userId, { id: userId }, "drafts", { limit: 1 });
  const draft = items[0];
  if (!draft) return null;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Button asChild variant="outline" leadingIcon={<FilePenLine aria-hidden />}>
        <Link href={indexHref(draft)}>Continue your draft</Link>
      </Button>
      <span className="min-w-0 truncate text-sm text-ink-tertiary">{draft.name}</span>
    </div>
  );
}

const SUMMARY_CARD = "flex flex-col gap-4 p-5";

async function FollowedSummary({ userId }: { userId: string }) {
  const summary = await getFollowedIndicesSummary(userId);
  if (summary.count === 0) {
    return (
      <Card padding="none" className={SUMMARY_CARD}>
        <div className="flex flex-col gap-1">
          <h2 className="heading-md text-ink">Indices you follow</h2>
          <p className="text-sm text-pretty text-ink-secondary">
            Follow a few indices and you will see how they moved today, on average, right here.
          </p>
        </div>
        <div>
          <Button asChild variant="outline" trailingIcon={<ArrowRight aria-hidden />}>
            <Link href="/explore">Find indices to follow</Link>
          </Button>
        </div>
      </Card>
    );
  }
  const { average, sampleSize } = summary;
  return (
    <Card padding="none" className={SUMMARY_CARD}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="heading-md text-ink">Indices you follow</h2>
          <p className="text-sm text-ink-secondary">
            An average of index returns, not a portfolio
            {summary.asOf ? ` · as of ${formatDate(summary.asOf, "medium")}` : ""}
          </p>
        </div>
        <span className="flex items-center gap-1.5">
          {summary.provenance.isDemo ? <DataBadge kind="demo" short /> : null}
          <DataBadge kind="total-return" short />
        </span>
      </div>
      <StatGroup>
        <Stat
          label="Following"
          value={formatCount(summary.count)}
          sub={pluralize(summary.count, "index", "indices")}
        />
        <Stat
          label="Average 1D"
          value={<Delta value={average.change1d} />}
          sub={`${summary.advancers} up · ${summary.decliners} down`}
        />
        <Stat
          label="Average 1Y"
          value={<Delta value={average.ret1y} />}
          sub={
            sampleSize.ret1y < summary.count
              ? `over ${sampleSize.ret1y} of ${summary.count} with a year of history`
              : "total return"
          }
        />
      </StatGroup>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <Disclaimer>
          {summary.disclaimer} Periods reaching back before an index was published use its
          hypothetical backtest.
        </Disclaimer>
        <Link
          href="/library?tab=following"
          className="hit-area inline-flex shrink-0 items-center gap-1 rounded-md text-sm font-medium text-accent-ink focus-ring"
        >
          See followed indices
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
    </Card>
  );
}

function FollowedSummarySkeleton() {
  return (
    <div aria-hidden className={`${SUMMARY_CARD} rounded-xl border border-line bg-surface`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
        <Skeleton className="h-5 w-16" />
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <div key={key} className="flex flex-col gap-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-3 w-24" />
          </div>
        ))}
      </div>
      <Skeleton className="h-3 w-full max-w-xl" />
    </div>
  );
}

/* ---------------------------------- your indices --------------------------------- */

function YourIndices({ userId }: { userId: string }) {
  return (
    <PageSection
      aria-labelledby="home-yours"
      className="min-w-0 lg:col-start-1 lg:row-start-1 lg:[--gutter:0px]"
    >
      <SectionHeader
        headingId="home-yours"
        title="Your indices"
        href="/library"
        linkLabel="Open your library"
      />
      <div className="flex flex-col gap-3">
        <h3 className="heading-sm text-ink-secondary">Created by you</h3>
        <SectionBoundary what="the indices you created">
          <Suspense fallback={<IndexCarouselSkeleton count={3} />}>
            <CreatedIndices userId={userId} />
          </Suspense>
        </SectionBoundary>
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="heading-sm text-ink-secondary">Following</h3>
        <SectionBoundary what="the indices you follow">
          <Suspense fallback={<IndexCarouselSkeleton count={3} />}>
            <FollowedIndices userId={userId} />
          </Suspense>
        </SectionBoundary>
      </div>
    </PageSection>
  );
}

async function CreatedIndices({ userId }: { userId: string }) {
  const viewer = { id: userId };
  const { items } = await listIndexCards(
    { scope: "visible", ownerId: userId, sort: "recent", limit: 10 },
    viewer,
  );
  return (
    <>
      <IndexCarousel
        items={items}
        aria-label="Indices you created"
        signedIn
        bleed
        empty={
          <EmptyState
            framed
            size="sm"
            icon={<LayoutGrid aria-hidden />}
            title="You have not created an index yet"
            body="Name an idea, pick a few companies and weight them. Drafts stay private until you publish."
            action={
              <Button asChild leadingIcon={<Plus aria-hidden />}>
                <Link href="/create">Create an index</Link>
              </Button>
            }
          />
        }
      />
      <AsOfNote items={items} className="mt-2" />
    </>
  );
}

async function FollowedIndices({ userId }: { userId: string }) {
  const { items } = await getFollowedIndices(userId, { limit: 10 });
  return (
    <>
      <IndexCarousel
        items={items}
        aria-label="Indices you follow"
        signedIn
        bleed
        empty={
          <EmptyState
            framed
            size="sm"
            icon={<Heart aria-hidden />}
            title="You are not following any indices yet"
            body="Follow an index to keep it here and see it in your daily average."
            action={
              <Button asChild variant="outline">
                <Link href="/explore">Explore indices</Link>
              </Button>
            }
          />
        }
      />
      <AsOfNote items={items} className="mt-2" />
    </>
  );
}

/* ---------------------------------- recommended ---------------------------------- */

function RecommendedSection({ userId }: { userId: string }) {
  return (
    <HomeSection
      id="recommended"
      title="Recommended for you"
      description="Based on the creators, companies and themes you follow. Suggestions to explore, not investment advice."
      what="recommendations"
      fallback={<RecommendedSkeleton />}
    >
      <RecommendedContent userId={userId} />
    </HomeSection>
  );
}

async function RecommendedContent({ userId }: { userId: string }) {
  const recommendations = await getRecommendedIndices({ id: userId }, { limit: 8 });
  if (recommendations.length === 0) {
    return (
      <EmptyState
        framed
        size="sm"
        icon={<Sparkles aria-hidden />}
        title="No suggestions right now"
        body="You already follow everything we would suggest. Browse by category to find something new."
        action={
          <Button asChild variant="outline">
            <Link href="/explore">Explore indices</Link>
          </Button>
        }
      />
    );
  }
  return (
    <HorizontalScroller aria-label="Recommended indices" bleed trackClassName="items-stretch">
      {recommendations.map(({ index, reason }) => (
        <div key={index.id} className={`${CAROUSEL_ITEM} flex flex-col gap-2`}>
          <p
            className="flex min-h-5 items-center gap-1.5 text-sm text-ink-secondary"
            data-slot="reason"
          >
            <Sparkles aria-hidden className="size-3.5 shrink-0 text-accent-ink" />
            <span className="truncate">{reason.text}</span>
          </p>
          <div className="flex-1">
            <IndexCard index={index} signedIn />
          </div>
        </div>
      ))}
    </HorizontalScroller>
  );
}

function RecommendedSkeleton() {
  return (
    <div aria-hidden className="flex gap-4 overflow-hidden">
      {[0, 1, 2].map((key) => (
        <div key={key} className={`${CAROUSEL_ITEM} flex shrink-0 flex-col gap-2`}>
          <Skeleton className="h-5 w-40" />
          <IndexCardSkeleton />
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------ activity ----------------------------------- */

function ActivitySection({ userId }: { userId: string }) {
  return (
    <HomeSection
      id="activity"
      title="From creators you follow"
      description="New indices and new versions of existing ones."
      what="activity from creators you follow"
      fallback={<ActivitySkeleton />}
    >
      <ActivityContent userId={userId} />
    </HomeSection>
  );
}

async function ActivityContent({ userId }: { userId: string }) {
  const viewer = { id: userId };
  const feed = await getActivityFeed(viewer, { limit: 6 });
  await connection();
  const now = new Date();
  if (feed.items.length > 0) {
    return (
      <Card padding="none">
        <ul className="flex flex-col divide-y divide-line" aria-label="Recent activity">
          {feed.items.map((item) => (
            <ActivityRow key={item.id} item={item} now={now} />
          ))}
        </ul>
      </Card>
    );
  }
  return <SuggestedCreators userId={userId} />;
}

function ActivityRow({ item, now }: { item: ActivityItem; now: Date }) {
  const { actor, index, source } = item;
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <Avatar
        name={actor.displayName}
        src={actor.avatarUrl}
        color={actor.avatarColor}
        size="sm"
        decorative
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-sm text-pretty text-ink">
          <Link href={`/u/${actor.username}`} className="link font-medium">
            {actor.displayName}
          </Link>{" "}
          published{" "}
          <Link href={indexHref(index)} className="link font-medium">
            {index.name}
          </Link>
          {item.kind === "forked" && source ? (
            <>
              , their own version of{" "}
              <Link href={`/i/${source.slug}`} className="link">
                {source.name}
              </Link>
            </>
          ) : null}
        </p>
        <time dateTime={item.at.toISOString()} className="text-xs text-ink-tertiary">
          {formatRelativeTime(item.at, now)}
        </time>
      </div>
      <IndexCover icon={index.icon} color={index.color} size="sm" />
    </li>
  );
}

async function SuggestedCreators({ userId }: { userId: string }) {
  const viewer = { id: userId };
  const trending = await loadTrending(userId);
  const seen = new Set<string>([userId]);
  const creators = trending.flatMap((index) => {
    if (seen.has(index.creator.id)) return [];
    seen.add(index.creator.id);
    return [index.creator];
  });
  const following = await Promise.all(
    creators.map((creator) => isFollowingUser(viewer, creator.id)),
  );
  const suggestions: PersonData[] = creators
    .filter((_, position) => !following[position])
    .slice(0, 3)
    .map((creator) => ({ ...creator, isFollowing: false }));
  return (
    <div className="flex flex-col gap-4">
      <EmptyState
        framed
        size="sm"
        icon={<Users aria-hidden />}
        title="Nothing new from people you follow"
        body={
          suggestions.length > 0
            ? "Follow a few creators and their new indices will appear here. These people are behind this week's trending indices."
            : "Follow creators from their profiles and their new indices will appear here."
        }
        action={
          suggestions.length > 0 ? null : (
            <Button asChild variant="outline">
              <Link href="/explore">Explore indices</Link>
            </Button>
          )
        }
      />
      {suggestions.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Creators to follow">
          {suggestions.map((person) => (
            <li key={person.id} className="min-w-0">
              <UserCard user={person} signedIn className="h-full" />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ActivitySkeleton() {
  return (
    <div aria-hidden className="rounded-xl border border-line bg-surface">
      {[0, 1, 2].map((key) => (
        <div
          key={key}
          className="flex items-start gap-3 border-b border-line px-4 py-3 last:border-b-0"
        >
          <Skeleton className="size-8 rounded-full" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-4/5" />
            <Skeleton className="h-3 w-16" />
          </div>
          <Skeleton className="size-8 rounded-md" />
        </div>
      ))}
    </div>
  );
}
