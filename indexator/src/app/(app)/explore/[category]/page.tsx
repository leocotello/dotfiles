import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BrowseView, BrowseViewSkeleton } from "@/components/explore/browse-view";
import { CategoryIcon, CATEGORY_COLORS } from "@/components/explore/category-tiles";
import { PageContainer } from "@/components/layout";
import { PageHeader, Skeleton } from "@/components/ui";
import { CATEGORIES, getCategory, isCategorySlug } from "@/lib/domain/categories";
import { listIndexCards } from "@/lib/indices";
import { pluralize } from "@/lib/utils/format";

/** The 13 categories are fixed: their headers are prerendered, the lists stream at request time. */
export function generateStaticParams() {
  return CATEGORIES.map((category) => ({ category: category.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/explore/[category]">): Promise<Metadata> {
  const category = getCategory((await params).category);
  if (!category) return { title: "Category not found", robots: { index: false } };
  return {
    title: `${category.name} indices`,
    description: `${category.description} Thematic stock indices in ${category.name} built by the Indexator community.`,
  };
}

async function CategoryCount({ slug }: { slug: string }) {
  // The first page tells whether there are more; the exact total comes with the list below.
  const { items, nextCursor } = await listIndexCards({ category: slug, limit: 60 }, null);
  return (
    <>
      {nextCursor ? `More than ${items.length} public indices` : pluralize(items.length, "public index", "public indices")}
    </>
  );
}

export default async function CategoryPage({
  params,
  searchParams,
}: PageProps<"/explore/[category]">) {
  const slug = (await params).category;
  if (!isCategorySlug(slug)) notFound();
  const category = getCategory(slug)!;

  return (
    <PageContainer className="flex flex-col gap-6 py-8 lg:gap-8 lg:py-10">
      <div data-index-color={CATEGORY_COLORS[slug]} className="flex flex-col gap-4">
        <PageHeader
          back={{ href: "/explore", label: "Explore" }}
          eyebrow="Category"
          title={
            <span className="flex items-center gap-4">
              <CategoryIcon slug={slug} icon={category.icon} size="lg" />
              <span className="min-w-0">{category.name}</span>
            </span>
          }
          description={
            <span className="flex flex-col gap-1">
              <span>{category.description}</span>
              <span className="text-ink-tertiary text-sm tabular-nums">
                <Suspense fallback={<Skeleton className="inline-block h-4 w-28 align-middle" />}>
                  <CategoryCount slug={slug} />
                </Suspense>
              </span>
            </span>
          }
        />
      </div>
      <Suspense fallback={<BrowseViewSkeleton />}>
        <BrowseView searchParams={searchParams} category={slug} />
      </Suspense>
    </PageContainer>
  );
}
