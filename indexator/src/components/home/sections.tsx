import { createElement, Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { CalendarDays, Flame, Star } from "lucide-react";

import { AsOfNote } from "@/components/explore/as-of-note";
import {
  IndexCarousel,
  IndexCarouselSkeleton,
  IndexGrid,
  IndexGridSkeleton,
  IndexOfTheDayCard,
  IndexOfTheDayCardSkeleton,
} from "@/components/index";
import { PageSection } from "@/components/layout/page";
import { Button, EmptyState, SectionHeader, Skeleton } from "@/components/ui";
import { CATEGORIES } from "@/lib/domain/categories";
import { getIndexIcon } from "@/lib/domain/icon-registry";
import { getIndexDetail } from "@/lib/indices";
import { getSearchSuggestions } from "@/lib/search";
import { pluralize } from "@/lib/utils/format";

import { loadEditorPicks, loadHeroExample, loadIndexOfTheDay, loadTrending } from "./data";
import { SectionBoundary } from "./section-boundary";

/* ------------------------------------ frame ------------------------------------ */

export interface HomeSectionProps {
  id: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  href?: string;
  linkLabel?: string;
  /** Completes "We could not load …" in the error state. */
  what: string;
  /** Same footprint as the content, so nothing shifts when it streams in. */
  fallback: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/**
 * One independently streamed region of the home page: a static header, then its content inside
 * an error boundary and a Suspense boundary of its own.
 */
export function HomeSection({
  id,
  title,
  description,
  href,
  linkLabel,
  what,
  fallback,
  className,
  children,
}: HomeSectionProps) {
  const headingId = `home-${id}`;
  return (
    <PageSection aria-labelledby={headingId} className={className}>
      <SectionHeader
        headingId={headingId}
        title={title}
        description={description}
        href={href}
        linkLabel={linkLabel}
      />
      <SectionBoundary what={what}>
        <Suspense fallback={fallback}>{children}</Suspense>
      </SectionBoundary>
    </PageSection>
  );
}

const exploreAction = (
  <Button asChild variant="outline">
    <Link href="/explore">Explore indices</Link>
  </Button>
);

/* -------------------------------- Index of the Day ------------------------------ */

export function IndexOfTheDaySection({ viewerId }: { viewerId: string | null }) {
  return (
    <HomeSection
      id="index-of-the-day"
      title="Index of the Day"
      description="One idea worth a closer look, chosen each day by our editors or by what the community engaged with most."
      what="the Index of the Day"
      fallback={<IndexOfTheDayCardSkeleton />}
    >
      <IndexOfTheDayContent viewerId={viewerId} />
    </HomeSection>
  );
}

async function IndexOfTheDayContent({ viewerId }: { viewerId: string | null }) {
  await connection();
  const pick = await loadIndexOfTheDay(viewerId);
  if (!pick) {
    return (
      <EmptyState
        framed
        size="sm"
        icon={<CalendarDays aria-hidden />}
        title="No Index of the Day yet"
        body="A new pick appears once an index has been published and drawn some interest. Until then, browse what others have built."
        action={exploreAction}
      />
    );
  }
  const viewer = viewerId ? { id: viewerId } : null;
  const detail = pick.blurb ? null : await getIndexDetail(pick.index.slug, viewer);
  return (
    <IndexOfTheDayCard
      pick={pick}
      signedIn={viewerId !== null}
      fallbackExcerpt={detail?.thesis || null}
    />
  );
}

/* ------------------------------------ Trending ---------------------------------- */

export function TrendingSection({ viewerId }: { viewerId: string | null }) {
  return (
    <HomeSection
      id="trending"
      title="Trending this week"
      description="Ranked by follows, saves, comments, likes and views over the last seven days, not by returns."
      href="/explore/all?sort=trending"
      linkLabel="All trending"
      what="trending indices"
      fallback={<IndexCarouselSkeleton />}
    >
      <TrendingContent viewerId={viewerId} />
    </HomeSection>
  );
}

async function TrendingContent({ viewerId }: { viewerId: string | null }) {
  await connection();
  const items = await loadTrending(viewerId);
  return (
    <>
      <IndexCarousel
        items={items}
        aria-label="Trending indices"
        signedIn={viewerId !== null}
        bleed
        empty={
          <EmptyState
            framed
            size="sm"
            icon={<Flame aria-hidden />}
            title="Nothing is trending yet"
            body="Indices that people follow, save and discuss this week will show up here."
            action={exploreAction}
          />
        }
      />
      <AsOfNote items={items} className="mt-2" />
    </>
  );
}

/* --------------------------------- Editor's picks ------------------------------- */

export function EditorPicksSection({
  viewerId,
  excludeHero = false,
}: {
  viewerId: string | null;
  /** Leave out the index the guest hero already features. */
  excludeHero?: boolean;
}) {
  return (
    <HomeSection
      id="editors-picks"
      title="Editor's picks"
      description="Indices our editors found well argued and carefully built."
      href="/explore/all?picks=1"
      linkLabel="All editor's picks"
      what="editor's picks"
      fallback={<IndexGridSkeleton count={3} />}
    >
      <EditorPicksContent viewerId={viewerId} excludeHero={excludeHero} />
    </HomeSection>
  );
}

async function EditorPicksContent({
  viewerId,
  excludeHero,
}: {
  viewerId: string | null;
  excludeHero: boolean;
}) {
  await connection();
  const [picks, featured, hero] = await Promise.all([
    loadEditorPicks(viewerId),
    loadIndexOfTheDay(viewerId),
    excludeHero ? loadHeroExample() : null,
  ]);
  const shown = picks
    .filter((index) => index.id !== hero?.id && index.id !== featured?.index.id)
    .slice(0, 3);
  return (
    <>
      <IndexGrid
        items={shown}
        signedIn={viewerId !== null}
        empty={
          <EmptyState
            framed
            size="sm"
            icon={<Star aria-hidden />}
            title="No editor's picks right now"
            body="Our editors highlight indices with a clear idea and a careful build. Explore everything in the meantime."
            action={exploreAction}
          />
        }
      />
      <AsOfNote items={shown} className="mt-2" />
    </>
  );
}

/* ----------------------------------- Categories --------------------------------- */

const CATEGORY_GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";
const TILE = "flex h-18 items-center gap-3 rounded-xl border border-line bg-surface px-3";

export function CategoriesSection() {
  return (
    <HomeSection
      id="categories"
      title="Browse by category"
      description="Thirteen themes, from artificial intelligence to companies led by their founders."
      href="/explore"
      linkLabel="Explore"
      what="the categories"
      fallback={<CategoryTilesSkeleton />}
    >
      <CategoryTiles />
    </HomeSection>
  );
}

async function CategoryTiles() {
  const { categories } = await getSearchSuggestions(null, {
    scope: "categories",
    limit: CATEGORIES.length,
  });
  const counts = new Map(categories.map((category) => [category.slug, category.indexCount]));
  return (
    <ul className={CATEGORY_GRID}>
      {CATEGORIES.map((category) => {
        const count = counts.get(category.slug) ?? 0;
        return (
          <li key={category.slug} className="min-w-0">
            <Link
              href={`/explore/${category.slug}`}
              className={`${TILE} group focus-ring transition-colors duration-fast hover:border-line-strong hover:bg-raised`}
            >
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-lg bg-fill text-ink-secondary group-hover:text-accent-ink [&_svg]:size-5"
              >
                {createElement(getIndexIcon(category.icon))}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="line-clamp-2 text-sm leading-tight font-medium text-ink">
                  {category.name}
                </span>
                <span className="text-xs text-ink-tertiary">
                  {count === 0 ? "No public indices yet" : pluralize(count, "index", "indices")}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function CategoryTilesSkeleton() {
  return (
    <ul aria-busy className={CATEGORY_GRID}>
      {CATEGORIES.map((category) => (
        <li key={category.slug} className={TILE}>
          <Skeleton className="size-10 shrink-0 rounded-lg" />
          <span className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </span>
        </li>
      ))}
    </ul>
  );
}
