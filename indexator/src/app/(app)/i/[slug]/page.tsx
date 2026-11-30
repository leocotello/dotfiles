import type { Metadata } from "next";
import { Suspense } from "react";

import { IndexPage, IndexPageSkeleton } from "@/components/index-detail/index-page";
import { PageContainer } from "@/components/layout";
import { getViewer } from "@/lib/auth";
import { categoryName } from "@/lib/domain/categories";
import { getIndexCard } from "@/lib/indices";

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const NOT_FOUND_METADATA: Metadata = {
  title: "Index not found",
  robots: { index: false, follow: false },
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const card = await getIndexCard(slug, await getViewer());
  if (!card) return NOT_FOUND_METADATA;

  const path = `/i/${card.slug}`;
  const isPublic = card.visibility === "public" && card.status === "published";
  if (!isPublic) {
    // Only the owner gets here: name the tab, but keep it out of search engines and previews.
    return {
      title: card.name,
      robots: { index: false, follow: false },
      alternates: { canonical: path },
    };
  }

  const description =
    card.tagline ||
    `${card.name}: a thematic basket of ${card.constituentsCount} companies in ${categoryName(card.category)}, by ${card.creator.displayName} on Indexator.`;
  const title = `${card.name} by ${card.creator.displayName}`;
  return {
    title: card.name,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", url: path, title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default function IndexDetailPage({ params, searchParams }: Props) {
  return (
    <PageContainer>
      <Suspense fallback={<IndexPageSkeleton />}>
        <IndexPage params={params} searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}
