import type { Metadata } from "next";
import { Suspense } from "react";

import { BrowseView, BrowseViewSkeleton } from "@/components/explore/browse-view";
import { PageContainer } from "@/components/layout";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = {
  title: "All indices",
  description:
    "Browse every public index on Indexator. Filter by category, the countries, markets, sectors and industries of their companies, size and age, and sort by trend, follows, age or performance.",
};

export default function AllIndicesPage({ searchParams }: PageProps<"/explore/all">) {
  return (
    <PageContainer className="flex flex-col gap-6 py-8 lg:gap-8 lg:py-10">
      <PageHeader
        back={{ href: "/explore", label: "Explore" }}
        title="All indices"
        description="Every public index, filtered your way. Filters stay in the address, so you can share a view or come back to it."
      />
      <Suspense fallback={<BrowseViewSkeleton />}>
        <BrowseView searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}
