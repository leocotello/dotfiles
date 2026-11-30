import type { Metadata } from "next";
import { Suspense } from "react";

import { CategoryTilesSkeleton } from "@/components/explore/category-tiles";
import { DiscoveryCarouselSkeleton } from "@/components/explore/discovery-card";
import { ExploreSearchField } from "@/components/explore/explore-controls";
import {
  CategoriesSection,
  EditorsPicksSection,
  EditorsPicksSkeleton,
  IndexCarouselSection,
  TopPerformingSection,
  TopPerformingSkeleton,
} from "@/components/explore/explore-sections";
import { PageContainer, PageSection } from "@/components/layout";
import { Disclaimer, PageHeader, SectionHeader } from "@/components/ui";

export const metadata: Metadata = {
  title: "Explore indices",
  description:
    "Discover thematic stock indices built by the Indexator community: trending ideas, editor's picks, top performers and 13 categories to browse.",
};

function Section({
  id,
  title,
  description,
  href,
  children,
}: {
  id: string;
  title: string;
  description: string;
  href?: string;
  children: React.ReactNode;
}) {
  return (
    <PageSection aria-labelledby={`${id}-title`}>
      <SectionHeader
        title={title}
        headingId={`${id}-title`}
        description={description}
        href={href}
        linkLabel="See all"
      />
      {children}
    </PageSection>
  );
}

export default function ExplorePage({ searchParams }: PageProps<"/explore">) {
  return (
    <PageContainer className="gap-section flex flex-col py-8 lg:py-10">
      <div className="flex flex-col gap-5">
        <PageHeader
          title="Explore"
          description="Thematic indices built by the community. Follow the ideas you find interesting, save them for later, or use one as the starting point for your own."
        />
        <ExploreSearchField className="max-w-2xl" />
      </div>

      <Section
        id="trending"
        title="Trending"
        description="The most activity this week: views, likes, comments, saves and follows."
        href="/explore/all?sort=trending"
      >
        <Suspense fallback={<DiscoveryCarouselSkeleton />}>
          <IndexCarouselSection sort="trending" label="Trending indices" />
        </Suspense>
      </Section>

      <Section
        id="picks"
        title="Editor's picks"
        description="Indices our editors find well argued and carefully built."
        href="/explore/all?picks=1"
      >
        <Suspense fallback={<EditorsPicksSkeleton />}>
          <EditorsPicksSection />
        </Suspense>
      </Section>

      <Section
        id="top"
        title="Top performing"
        description="Ranked by total return over the period you choose. Past performance, often a backtest, says nothing about the future."
      >
        <Suspense fallback={<TopPerformingSkeleton />}>
          <TopPerformingSection searchParams={searchParams} />
        </Suspense>
      </Section>

      <Section
        id="followed"
        title="Most followed"
        description="The indices the most people keep an eye on."
        href="/explore/all?sort=mostFollowed"
      >
        <Suspense fallback={<DiscoveryCarouselSkeleton />}>
          <IndexCarouselSection sort="mostFollowed" label="Most followed indices" />
        </Suspense>
      </Section>

      <Section
        id="recent"
        title="Recently created"
        description="Fresh ideas, newest first."
        href="/explore/all?sort=recent"
      >
        <Suspense fallback={<DiscoveryCarouselSkeleton />}>
          <IndexCarouselSection sort="recent" label="Recently created indices" />
        </Suspense>
      </Section>

      <Section
        id="categories"
        title="Browse by category"
        description="Thirteen themes, from semiconductors to space."
        href="/explore/all"
      >
        <Suspense fallback={<CategoryTilesSkeleton />}>
          <CategoriesSection />
        </Suspense>
      </Section>

      <Disclaimer preset="standing" withLink className="max-w-3xl" />
    </PageContainer>
  );
}
