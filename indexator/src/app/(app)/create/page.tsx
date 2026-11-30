import type { Metadata } from "next";
import { Suspense } from "react";

import { CreateBuilderLoader } from "@/components/builder/loaders";
import { BuilderSkeleton } from "@/components/builder/skeleton";
import { PageContainer } from "@/components/layout";

export const metadata: Metadata = {
  title: "Create an index",
  description:
    "Build your own thematic stock index in five steps: name it, add companies, set the weights, choose the rules, then preview and publish.",
  robots: { index: false, follow: false },
};

/** `/create`, `/create?draft=<id>`, `/create?from=<slug>` — the index builder. */
export default function CreatePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <PageContainer className="py-6 lg:py-10">
      <Suspense fallback={<BuilderSkeleton />}>
        <CreateBuilderLoader searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}
