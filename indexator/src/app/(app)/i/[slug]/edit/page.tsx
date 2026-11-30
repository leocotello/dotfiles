import type { Metadata } from "next";
import { Suspense } from "react";

import { EditBuilderLoader } from "@/components/builder/loaders";
import { BuilderSkeleton } from "@/components/builder/skeleton";
import { PageContainer } from "@/components/layout";

export const metadata: Metadata = {
  title: "Edit index",
  description:
    "Change the details, companies, weights or rules of your published index. Composition changes start a new version; past values stay as they were.",
  robots: { index: false, follow: false },
};

/** `/i/<slug>/edit` — the builder for a published index, for its owner only. */
export default function EditIndexPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <PageContainer className="py-6 lg:py-10">
      <Suspense fallback={<BuilderSkeleton />}>
        <EditBuilderLoader params={params} />
      </Suspense>
    </PageContainer>
  );
}
