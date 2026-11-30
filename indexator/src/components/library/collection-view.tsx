import Link from "next/link";
import { notFound } from "next/navigation";

import { IndexCardSkeleton, IndexGrid } from "@/components/index";
import { PageContainer } from "@/components/layout";
import { CreatorChip } from "@/components/social";
import { Button, Disclaimer, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { getFollowedIndices, getSavedIndices, getUserIndices } from "@/lib/indices";
import type { IndexCardData } from "@/lib/indices/types";
import { getCollection } from "@/lib/social";
import type { CollectionDetail } from "@/lib/social/types";
import { pluralize } from "@/lib/utils/format";

import { type AddCandidate } from "./add-indices-dialog";
import { CollectionItemsEditor } from "./collection-items-editor";
import { CollectionOwnerTools } from "./collection-owner-tools";
import { VisibilityBadge } from "./collection-card";
import { ShareCollectionButton } from "./share-collection-button";

const CANDIDATE_LIMIT = 60;

/** Followed, saved and own published indices that are not in the collection yet. */
async function loadCandidates(userId: string, collection: CollectionDetail) {
  const viewer = { id: userId };
  const options = { limit: CANDIDATE_LIMIT };
  const [own, ownPrivate, followed, saved] = await Promise.all([
    getUserIndices(userId, viewer, "published", options),
    getUserIndices(userId, viewer, "private", options),
    getFollowedIndices(userId, options),
    getSavedIndices(userId, options),
  ]);
  const inCollection = new Set(collection.items.map((item) => item.id));
  const byId = new Map<string, AddCandidate>();
  const add = (items: readonly IndexCardData[], source: AddCandidate["sources"][number]) => {
    for (const index of items) {
      if (inCollection.has(index.id)) continue;
      const entry = byId.get(index.id);
      if (entry) entry.sources.push(source);
      else
        byId.set(index.id, {
          id: index.id,
          slug: index.slug,
          name: index.name,
          tagline: index.tagline,
          icon: index.icon,
          color: index.color,
          creator: index.creator.displayName,
          visibility: index.visibility,
          sources: [source],
        });
    }
  };
  add(own.items, "yours");
  add(ownPrivate.items, "yours");
  add(followed.items, "following");
  add(saved.items, "saved");
  return [...byId.values()];
}

/** One collection: header, owner tools (edit, add, reorder, remove, delete) and its indices. */
export async function CollectionView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await getViewer();
  const collection = await getCollection(id, viewer);
  if (!collection) notFound();

  const candidates =
    collection.isOwner && viewer ? await loadCandidates(viewer.id, collection) : [];
  const signedIn = viewer !== null;
  const path = `/collections/${collection.id}`;

  return (
    <PageContainer className="gap-8">
      <PageHeader
        eyebrow="Collection"
        back={
          collection.isOwner ? { href: "/library?tab=collections", label: "My indices" } : undefined
        }
        title={collection.name}
        description={collection.description || undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {collection.isPublic ? <ShareCollectionButton path={path} /> : null}
            {collection.isOwner ? (
              <CollectionOwnerTools collection={collection} candidates={candidates} />
            ) : null}
          </div>
        }
      />
      <div className="-mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <CreatorChip creator={collection.owner} size="sm" prefix="by" />
        <span aria-hidden className="text-ink-tertiary">
          ·
        </span>
        <span className="text-ink-secondary">
          {pluralize(collection.itemCount, "index", "indices")}
        </span>
        <VisibilityBadge isPublic={collection.isPublic} />
      </div>

      <section aria-labelledby="collection-items" className="flex flex-col gap-4">
        <h2 id="collection-items" className="sr-only">
          Indices in this collection
        </h2>
        {collection.items.length === 0 ? (
          collection.isOwner ? (
            <EmptyState
              framed
              title="This collection is empty"
              body="Add indices you follow, saved or built yourself. You can also use the save button on any index card."
              action={
                <CollectionOwnerTools collection={collection} candidates={candidates} only="add" />
              }
            />
          ) : (
            <EmptyState
              framed
              title="No indices to show"
              body="There is nothing in this collection you can see right now."
              action={
                <Button asChild variant="outline">
                  <Link href="/explore">Explore indices</Link>
                </Button>
              }
            />
          )
        ) : collection.isOwner ? (
          <CollectionItemsEditor
            key={collection.items
              .map((item) => item.id)
              .sort()
              .join(",")}
            collectionId={collection.id}
            items={collection.items}
          />
        ) : (
          <IndexGrid items={collection.items} signedIn={signedIn} />
        )}
      </section>

      {collection.items.length > 0 ? <Disclaimer preset="standing" withLink /> : null}
    </PageContainer>
  );
}

export function CollectionViewSkeleton() {
  return (
    <PageContainer className="gap-8" aria-busy>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-10 w-64 max-w-full" />
        <Skeleton className="h-5 w-80 max-w-full" />
      </div>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <li key={i}>
            <IndexCardSkeleton />
          </li>
        ))}
      </ul>
    </PageContainer>
  );
}
