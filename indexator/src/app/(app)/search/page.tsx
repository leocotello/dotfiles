import type { Metadata } from "next";
import { Suspense } from "react";

import { PageContainer } from "@/components/layout";
import { SearchView, SearchViewSkeleton } from "@/components/search/search-view";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = {
  title: "Search",
  description:
    "Search Indexator for thematic indices, companies by name or ticker, creators and categories.",
  robots: { index: false, follow: true },
};

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <PageContainer className="flex flex-col gap-6 py-8 lg:gap-8 lg:py-10">
      <PageHeader
        title="Search"
        description="Indices, companies, creators and categories in one place."
      />
      <Suspense fallback={<SearchViewSkeleton />}>
        <SearchView searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}
