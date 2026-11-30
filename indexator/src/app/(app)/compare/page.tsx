import type { Metadata } from "next";
import { Suspense } from "react";

import { CompareView, CompareViewSkeleton } from "@/components/compare/compare-view";
import { PageContainer } from "@/components/layout";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = {
  title: "Compare indices",
  description:
    "Compare up to four thematic indices side by side: performance rebased to a common start, returns, risk, shared companies and sector exposure.",
  robots: { index: false, follow: true },
};

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default function ComparePage({ searchParams }: Props) {
  return (
    <PageContainer className="gap-8 lg:gap-10">
      <PageHeader
        title="Compare indices"
        description="Put two to four indices side by side: how they moved from a common start, how risky they were and how much they hold in common."
      />
      <Suspense fallback={<CompareViewSkeleton />}>
        <CompareView searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}
