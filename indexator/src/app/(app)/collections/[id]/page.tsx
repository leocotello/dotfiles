import type { Metadata } from "next";
import { Suspense } from "react";

import { CollectionView, CollectionViewSkeleton } from "@/components/library/collection-view";
import { getViewer } from "@/lib/auth";
import { getCollection } from "@/lib/social";
import { pluralize } from "@/lib/utils/format";

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const collection = await getCollection(id, await getViewer());
  if (!collection)
    return { title: "Collection not found", robots: { index: false, follow: false } };

  const description =
    collection.description ||
    `${collection.name}: a collection of ${pluralize(collection.itemCount, "thematic index", "thematic indices")} by ${collection.owner.displayName} on Indexator.`;
  if (!collection.isPublic) {
    return { title: collection.name, description, robots: { index: false, follow: false } };
  }
  const path = `/collections/${collection.id}`;
  return {
    title: collection.name,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", url: path, title: collection.name, description },
  };
}

export default function CollectionPage({ params }: Props) {
  return (
    <Suspense fallback={<CollectionViewSkeleton />}>
      <CollectionView params={params} />
    </Suspense>
  );
}
