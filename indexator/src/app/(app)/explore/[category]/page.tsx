import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BrowseView, BrowseViewSkeleton } from "@/components/explore/browse-view";
import { CategoryIcon, CATEGORY_COLORS } from "@/components/explore/category-tiles";
import { PageContainer } from "@/components/layout";
import { PageHeader, Skeleton } from "@/components/ui";
import { CATEGORIES, getCategory, isCategorySlug } from "@/lib/domain/categories";
import { countIndexCards } from "@/lib/indices";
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
  const count = await countIndexCards({ category: slug }, null);
  return <>{pluralize(count, "public index", "public indices")}</>;
}

/** The category header and list; reads `params`, so it streams inside the page's Suspense. */
async function CategoryContent({
  params,
  searchParams,
}: Pick<PageProps<"/explore/[category]">, "params" | "searchParams">) {
  const slug = (await params).category;
  if (!isCategorySlug(slug)) notFound();
  const category = getCategory(slug)!;

  return (
    <>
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
          description={category.description}
        >
          <div className="text-ink-tertiary -mt-2 text-sm tabular-nums">
            <Suspense fallback={<Skeleton className="h-4 w-28" />}>
              <CategoryCount slug={slug} />
            </Suspense>
          </div>
        </PageHeader>
      </div>
      <Suspense fallback={<BrowseViewSkeleton />}>
        <BrowseView searchParams={searchParams} category={slug} />
      </Suspense>
    </>
  );
}

function CategoryHeaderSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-5">
      <Skeleton className="h-8 w-24" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-20" />
        <div className="flex items-center gap-4">
          <Skeleton className="size-14 rounded-xl" />
          <Skeleton className="h-10 w-64 max-w-full" />
        </div>
        <Skeleton className="h-6 w-full max-w-xl" />
        <Skeleton className="h-4 w-28" />
      </div>
    </div>
  );
}

export default function CategoryPage({ params, searchParams }: PageProps<"/explore/[category]">) {
  return (
    <PageContainer className="flex flex-col gap-6 py-8 lg:gap-8 lg:py-10">
      <Suspense
        fallback={
          <>
            <CategoryHeaderSkeleton />
            <BrowseViewSkeleton />
          </>
        }
      >
        <CategoryContent params={params} searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}
