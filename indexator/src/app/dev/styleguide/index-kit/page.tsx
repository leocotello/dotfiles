import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { Logo } from "@/components/brand/logo";
import {
  IndexCard,
  IndexCardSkeleton,
  IndexCarousel,
  IndexCarouselSkeleton,
  IndexCover,
  IndexGrid,
  IndexGridSkeleton,
  IndexOfTheDayCard,
  IndexRankList,
  IndexRankListSkeleton,
  ShareDialog,
} from "@/components/index";
import { ThemeToggle } from "@/components/layout/theme-client";
import {
  CreatorChip,
  FollowIndexButton,
  LikeButton,
  NotificationItem,
  SaveButton,
  UserCard,
  UserListItem,
  type PersonData,
} from "@/components/social";
import { EmptyState, SectionHeader } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { env } from "@/lib/config/env";
import { INDEX_COLORS } from "@/lib/domain/colors";
import { INDEX_ICONS } from "@/lib/domain/icons";
import { getIndexDetail, listIndexCards } from "@/lib/indices";
import type { IndexCardData } from "@/lib/indices/types";
import { getIndexOfTheDay, getProfile, listNotifications } from "@/lib/social";
import { todayISO } from "@/lib/utils/dates";

export const metadata: Metadata = { title: "Index kit", robots: { index: false } };

const SECTIONS = [
  ["covers", "Covers"],
  ["cards", "Cards"],
  ["feature", "Feature"],
  ["lists", "Lists"],
  ["engagement", "Engagement"],
  ["people", "People"],
  ["notifications", "Notifications"],
  ["states", "States"],
] as const;

const PEOPLE = ["indexator", "marina_alves", "priya_raman", "demo"];

export default function IndexKitPage() {
  if (process.env.NODE_ENV === "production" && !env.ENABLE_DEV_TOOLS) notFound();

  return (
    <div className="min-h-dvh bg-paper">
      <header className="sticky top-0 z-sticky border-b border-line bg-paper pt-safe">
        <div className="mx-auto flex h-(--topbar-h) max-w-(--content-max) items-center justify-between gap-4 px-gutter">
          <div className="flex items-center gap-3">
            <Link
              href="/dev/styleguide"
              aria-label="Design system"
              className="hit-area inline-flex rounded-md p-1 text-ink focus-ring"
            >
              <Logo height={18} title={null} />
            </Link>
            <span className="text-sm text-ink-tertiary">Index kit</span>
          </div>
          <ThemeToggle />
        </div>
        <nav aria-label="Sections" className="mx-auto max-w-(--content-max) px-gutter">
          <ul className="-mx-1 scrollbar-none flex gap-1 overflow-x-auto pb-2">
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="inline-flex h-8 items-center rounded-md px-2 text-sm whitespace-nowrap text-ink-secondary focus-ring hover:bg-fill hover:text-ink pointer-coarse:h-11"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <main className="mx-auto flex max-w-(--content-max) flex-col gap-section px-gutter py-10">
        <div className="flex flex-col gap-2">
          <h1 className="display-lg text-ink">Index kit</h1>
          <p className="max-w-2xl text-base text-pretty text-ink-secondary">
            The product building blocks on the seeded database. Engagement buttons call the real
            actions: sign in with the demo account to try them. All figures are demo data.
          </p>
        </div>
        <Suspense fallback={<GallerySkeleton />}>
          <Gallery />
        </Suspense>
      </main>
    </div>
  );
}

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-28 flex-col gap-5">
      <SectionHeader title={title} description={description} headingId={`${id}-title`} />
      {children}
    </section>
  );
}

function GallerySkeleton() {
  return (
    <div className="flex flex-col gap-section">
      <IndexGridSkeleton count={3} />
      <IndexCardSkeleton variant="feature" />
      <IndexRankListSkeleton />
    </div>
  );
}

function stressCopy(index: IndexCardData): IndexCardData {
  return {
    ...index,
    name: "The Extraordinarily Long-Named Global Semiconductor Supply Chain and Advanced Packaging Basket",
    tagline:
      "A deliberately long tagline that keeps going to check that two lines are the most a card ever shows before it truncates the rest of the sentence.",
    followersCount: 128_400,
    constituentsCount: 50,
  };
}

async function Gallery() {
  await connection();
  const viewer = await getViewer();
  const signedIn = viewer !== null;
  const now = new Date();
  const [trending, top, own, pick, profiles, notifications] = await Promise.all([
    listIndexCards({ sort: "trending", limit: 9 }, viewer),
    listIndexCards({ sort: "performance", period: "1Y", limit: 5 }, viewer),
    viewer ? listIndexCards({ scope: "visible", ownerId: viewer.id, limit: 6 }, viewer) : null,
    getIndexOfTheDay(todayISO(now), viewer),
    Promise.all(PEOPLE.map((username) => getProfile(username, viewer))),
    viewer ? listNotifications(viewer.id, { limit: 6 }) : null,
  ]);
  const featured = trending.items[0];
  const [detail, featuredDetail] = await Promise.all([
    pick ? getIndexDetail(pick.index.slug, viewer) : null,
    featured ? getIndexDetail(featured.slug, viewer) : null,
  ]);
  const people: PersonData[] = profiles.flatMap((profile) =>
    profile
      ? [
          {
            ...profile.user,
            isFollowing: profile.isFollowing,
            isSelf: profile.isSelf,
            followersCount: profile.counts?.followers ?? null,
          },
        ]
      : [],
  );

  if (!featured) {
    return <EmptyState framed title="No seeded indices" body="Run npm run db:setup first." />;
  }

  return (
    <>
      <Section
        id="covers"
        title="IndexCover"
        description="Every icon on its colour, and the four sizes."
      >
        <div className="flex flex-wrap items-end gap-3">
          {(["sm", "md", "lg", "xl"] as const).map((size) => (
            <IndexCover
              key={size}
              icon={featured.icon}
              color={featured.color}
              size={size}
              label={`${size} cover`}
            />
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {INDEX_ICONS.map((icon, i) => (
            <IndexCover
              key={icon}
              icon={icon}
              color={INDEX_COLORS[i % INDEX_COLORS.length]}
              size="sm"
            />
          ))}
        </div>
      </Section>

      <Section
        id="cards"
        title="IndexCard"
        description="Default grid cards, trending order. The last one is a layout stress test (a real index with a replaced name)."
      >
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {trending.items.slice(0, 5).map((index) => (
            <li key={index.id} className="min-w-0">
              <IndexCard index={index} signedIn={signedIn} />
            </li>
          ))}
          <li className="min-w-0">
            <IndexCard index={stressCopy(featured)} actions={false} />
          </li>
        </ul>
        <div className="grid gap-2 lg:grid-cols-2">
          {trending.items.slice(0, 3).map((index) => (
            <IndexCard key={index.id} index={index} variant="compact" signedIn={signedIn} />
          ))}
          <IndexCard index={stressCopy(featured)} variant="compact" />
        </div>
      </Section>

      <Section id="feature" title="Feature and Index of the Day">
        {pick ? (
          <IndexOfTheDayCard pick={pick} signedIn={signedIn} fallbackExcerpt={detail?.thesis} />
        ) : (
          <EmptyState framed title="No Index of the Day" body="No index qualifies today." />
        )}
        <IndexCard
          index={featured}
          variant="feature"
          signedIn={signedIn}
          excerpt={featuredDetail?.thesis}
        />
      </Section>

      <Section id="lists" title="Carousel and rank list">
        <IndexCarousel aria-label="Trending indices" items={trending.items} signedIn={signedIn} />
        <IndexRankList items={top.items} />
      </Section>

      {own ? (
        <Section
          id="own"
          title="Your indices"
          description="Private and draft indices of the signed-in account."
        >
          <IndexGrid items={own.items} signedIn={signedIn} />
        </Section>
      ) : null}

      <Section
        id="engagement"
        title="Engagement"
        description={
          signedIn
            ? "Signed in: changes are real and persist."
            : "Signed out: every control opens the sign-in prompt."
        }
      >
        <div className="flex flex-wrap items-center gap-2" data-testid="engagement-row">
          <FollowIndexButton
            indexId={featured.id}
            following={featured.viewer.following}
            followersCount={featured.followersCount}
            isOwner={featured.viewer.isOwner}
            showCount
            signedIn={signedIn}
          />
          <LikeButton
            indexId={featured.id}
            liked={featured.viewer.liked}
            likesCount={featured.likesCount}
            signedIn={signedIn}
          />
          <SaveButton
            indexId={featured.id}
            saved={featured.viewer.saved}
            signedIn={signedIn}
            iconOnly={false}
            variant="outline"
          />
          <ShareDialog index={featured} />
        </div>
        <p className="text-sm text-ink-tertiary">
          Acting on{" "}
          <Link className="link" href={`/i/${featured.slug}`}>
            {featured.name}
          </Link>
          .
        </p>
      </Section>

      <Section id="people" title="People">
        <div className="flex flex-wrap gap-4">
          {people.map((person) => (
            <CreatorChip key={person.id} creator={person} size="md" />
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {people.map((person) => (
            <UserCard key={person.id} user={person} signedIn={signedIn} />
          ))}
        </div>
        <div className="divide-y divide-line rounded-xl border border-line bg-surface px-4">
          {people.map((person) => (
            <UserListItem key={person.id} user={person} signedIn={signedIn} />
          ))}
        </div>
      </Section>

      <Section id="notifications" title="Notifications">
        {notifications && notifications.items.length > 0 ? (
          <div className="flex flex-col gap-1 rounded-xl border border-line bg-surface p-2">
            {notifications.items.map((item) => (
              <NotificationItem key={item.id} notification={item} now={now} />
            ))}
          </div>
        ) : (
          <EmptyState
            framed
            size="sm"
            title="No notifications"
            body="Sign in with the demo account to see its notifications."
          />
        )}
      </Section>

      <Section id="states" title="States" description="No track record, empty lists and skeletons.">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <IndexCard
            index={{ ...featured, stats: null, sparkline: [] }}
            signedIn={signedIn}
            actions={false}
          />
          <IndexCardSkeleton />
          <IndexGrid items={[]} />
        </div>
        <IndexCardSkeleton variant="compact" />
        <IndexCarouselSkeleton count={3} />
        <IndexRankListSkeleton count={3} />
      </Section>
    </>
  );
}
