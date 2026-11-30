/**
 * Collections: named, ordered groups of indices a user curates ("Energy transition ideas").
 *
 * Privacy:
 * - a private collection is visible to its owner only (anyone else gets `null` / not found);
 * - a public collection is visible to everyone — unless its owner's profile is private, which
 *   hides it from others like the rest of their lists;
 * - a collection never reveals an index the viewer may not see: items, counts and covers only
 *   include indices visible to the viewer.
 */

import "server-only";

import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";

import { collectionItems, collections, db, indices, users, type DbExecutor } from "@/lib/db";
import { listIndexCards, visibleToViewer } from "@/lib/indices";
import { requestTime } from "@/lib/indices/request-time";
import { writeTransaction } from "@/lib/indices/write-lock";

import {
  failure,
  INDEX_NOT_FOUND,
  invalidInput,
  toUserSummary,
  userSummaryColumns,
  visibleIndex,
} from "./internal";
import {
  collectionIdSchema,
  collectionItemSchema,
  createCollectionSchema,
  MAX_COLLECTION_ITEMS,
  MAX_COLLECTIONS_PER_USER,
  reorderCollectionSchema,
  updateCollectionSchema,
} from "./schemas";
import type {
  CollectionCover,
  CollectionDetail,
  CollectionMembership,
  CollectionSummary,
  IndexCardData,
  MutationResult,
  Viewer,
} from "./types";

const COVER_COUNT = 4;
/** `listIndexCards` serves at most this many ids per call. */
const CARD_CHUNK = 60;

const COLLECTION_NOT_FOUND = failure("not_found", "This collection does not exist.");

/* ------------------------------------ reads ------------------------------------ */

interface VisibleItem extends CollectionCover {
  collectionId: string;
}

/** Items of the collections that `viewer` may see, in collection order. */
async function visibleItems(
  executor: DbExecutor,
  collectionIds: readonly string[],
  viewer: Viewer,
): Promise<VisibleItem[]> {
  if (collectionIds.length === 0) return [];
  return executor
    .select({
      collectionId: collectionItems.collectionId,
      id: indices.id,
      slug: indices.slug,
      name: indices.name,
      icon: indices.icon,
      color: indices.color,
    })
    .from(collectionItems)
    .innerJoin(indices, eq(indices.id, collectionItems.indexId))
    .where(and(inArray(collectionItems.collectionId, [...collectionIds]), visibleToViewer(viewer)))
    .orderBy(
      asc(collectionItems.collectionId),
      asc(collectionItems.position),
      asc(collectionItems.addedAt),
    );
}

type CollectionRow = typeof collections.$inferSelect;

function summarize(row: CollectionRow, items: VisibleItem[]): CollectionSummary {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isPublic: row.isPublic,
    itemCount: items.length,
    covers: items.slice(0, COVER_COUNT).map(({ id, slug, name, icon, color }) => ({
      id,
      slug,
      name,
      icon,
      color,
    })),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function groupItems(items: VisibleItem[]): Map<string, VisibleItem[]> {
  const grouped = new Map<string, VisibleItem[]>();
  for (const item of items) {
    const list = grouped.get(item.collectionId) ?? [];
    list.push(item);
    grouped.set(item.collectionId, list);
  }
  return grouped;
}

/** Cards for index ids, in the order given (ids the viewer may not see are dropped). */
export async function cardsInOrder(
  ids: readonly string[],
  viewer: Viewer,
): Promise<IndexCardData[]> {
  const byId = new Map<string, IndexCardData>();
  for (let start = 0; start < ids.length; start += CARD_CHUNK) {
    const chunk = ids.slice(start, start + CARD_CHUNK);
    const page = await listIndexCards(
      { ids: chunk, scope: "visible", limit: CARD_CHUNK, sort: "recent" },
      viewer,
    );
    for (const card of page.items) byId.set(card.id, card);
  }
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/**
 * A user's collections as `viewer` may see them, most recently updated first: all of them for the
 * owner, public ones for others (none when the owner's profile is private). Item counts and covers
 * only count indices the viewer can see.
 */
export async function listUserCollections(
  ownerId: string,
  viewer: Viewer,
): Promise<CollectionSummary[]> {
  await requestTime();
  const isOwner = viewer?.id === ownerId;
  if (!isOwner) {
    const [owner] = await db
      .select({ isPrivate: users.isPrivate })
      .from(users)
      .where(eq(users.id, ownerId))
      .limit(1);
    if (!owner || owner.isPrivate) return [];
  }
  const rows = await db
    .select()
    .from(collections)
    .where(
      and(eq(collections.userId, ownerId), isOwner ? undefined : eq(collections.isPublic, true)),
    )
    .orderBy(desc(collections.updatedAt), asc(collections.id));
  const grouped = groupItems(
    await visibleItems(
      db,
      rows.map((row) => row.id),
      viewer,
    ),
  );
  return rows.map((row) => summarize(row, grouped.get(row.id) ?? []));
}

/** One collection with its index cards, or `null` when it does not exist or `viewer` may not see it. */
export async function getCollection(
  collectionId: string,
  viewer: Viewer,
): Promise<CollectionDetail | null> {
  await requestTime();
  const [row] = await db
    .select({ collection: collections, owner: userSummaryColumns, ownerIsPrivate: users.isPrivate })
    .from(collections)
    .innerJoin(users, eq(users.id, collections.userId))
    .where(eq(collections.id, collectionId))
    .limit(1);
  if (!row) return null;
  const isOwner = viewer?.id === row.collection.userId;
  if (!isOwner && (!row.collection.isPublic || row.ownerIsPrivate)) return null;

  const items = await visibleItems(db, [collectionId], viewer);
  const cards = await cardsInOrder(
    items.map((item) => item.id),
    viewer,
  );
  return {
    ...summarize(row.collection, items),
    owner: toUserSummary(row.owner),
    isOwner,
    items: cards,
  };
}

/**
 * The user's own collections for the "Save to collection" menu, with whether each one holds the
 * index. `null` when the index is not visible to the user.
 */
export async function getCollectionsForIndex(
  userId: string,
  indexId: string,
): Promise<CollectionMembership[] | null> {
  await requestTime();
  const viewer = { id: userId };
  if (!(await visibleIndex(db, indexId, viewer))) return null;
  const rows = await db
    .select({
      id: collections.id,
      name: collections.name,
      isPublic: collections.isPublic,
      containsIndex: sql<number>`exists (select 1 from ${collectionItems} where ${collectionItems.collectionId} = ${collections.id} and ${collectionItems.indexId} = ${indexId})`,
    })
    .from(collections)
    .where(eq(collections.userId, userId))
    .orderBy(desc(collections.updatedAt), asc(collections.id));
  const grouped = groupItems(
    await visibleItems(
      db,
      rows.map((row) => row.id),
      viewer,
    ),
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    isPublic: row.isPublic,
    itemCount: grouped.get(row.id)?.length ?? 0,
    containsIndex: Number(row.containsIndex) === 1,
  }));
}

/* ---------------------------------- mutations ---------------------------------- */

async function ownedCollection(executor: DbExecutor, collectionId: string, userId: string) {
  const [row] = await executor
    .select()
    .from(collections)
    .where(and(eq(collections.id, collectionId), eq(collections.userId, userId)))
    .limit(1);
  return row ?? null;
}

async function visibleItemCount(
  executor: DbExecutor,
  collectionId: string,
  userId: string,
): Promise<number> {
  const [row] = await executor
    .select({ value: count() })
    .from(collectionItems)
    .innerJoin(indices, eq(indices.id, collectionItems.indexId))
    .where(and(eq(collectionItems.collectionId, collectionId), visibleToViewer({ id: userId })));
  return row?.value ?? 0;
}

async function appendItem(executor: DbExecutor, collectionId: string, indexId: string) {
  const [stats] = await executor
    .select({
      items: count(),
      last: sql<number | null>`max(${collectionItems.position})`,
    })
    .from(collectionItems)
    .where(eq(collectionItems.collectionId, collectionId));
  if ((stats?.items ?? 0) >= MAX_COLLECTION_ITEMS) return "full" as const;
  const inserted = await executor
    .insert(collectionItems)
    .values({ collectionId, indexId, position: (stats?.last ?? -1) + 1 })
    .onConflictDoNothing()
    .returning({ indexId: collectionItems.indexId });
  if (inserted.length > 0) {
    await executor
      .update(collections)
      .set({ updatedAt: new Date() })
      .where(eq(collections.id, collectionId));
  }
  return inserted.length > 0;
}

const FULL = failure(
  "conflict",
  `A collection can hold at most ${MAX_COLLECTION_ITEMS} indices.`,
);

/**
 * Creates a collection (private unless `isPublic`), optionally with a first index the user can
 * see. At most `MAX_COLLECTIONS_PER_USER` per user.
 */
export async function createCollection(
  userId: string,
  input: unknown,
): Promise<MutationResult<{ id: string; name: string; isPublic: boolean }>> {
  const parsed = createCollectionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { name, description = "", isPublic = false, indexId } = parsed.data;

  const outcome = await writeTransaction(async (tx) => {
    const [owned] = await tx
      .select({ value: count() })
      .from(collections)
      .where(eq(collections.userId, userId));
    if ((owned?.value ?? 0) >= MAX_COLLECTIONS_PER_USER) return "too_many" as const;
    if (indexId && !(await visibleIndex(tx, indexId, { id: userId }))) {
      return "index_missing" as const;
    }
    const [row] = await tx
      .insert(collections)
      .values({ userId, name, description, isPublic })
      .returning({ id: collections.id });
    if (indexId) await appendItem(tx, row.id, indexId);
    return row.id;
  });

  if (outcome === "too_many") {
    return failure("conflict", `You can have at most ${MAX_COLLECTIONS_PER_USER} collections.`);
  }
  if (outcome === "index_missing") return INDEX_NOT_FOUND;
  return { ok: true, id: outcome, name, isPublic };
}

/** Renames, re-describes and/or changes the visibility of one of the user's collections. */
export async function updateCollection(
  userId: string,
  input: unknown,
): Promise<MutationResult<{ id: string; name: string; description: string; isPublic: boolean }>> {
  const parsed = updateCollectionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { id, ...changes } = parsed.data;
  const updated = await writeTransaction(async (tx) => {
    const [row] = await tx
      .update(collections)
      .set({ ...changes, updatedAt: new Date() })
      .where(and(eq(collections.id, id), eq(collections.userId, userId)))
      .returning();
    return row ?? null;
  });
  if (!updated) return COLLECTION_NOT_FOUND;
  return {
    ok: true,
    id,
    name: updated.name,
    description: updated.description,
    isPublic: updated.isPublic,
  };
}

/** Deletes one of the user's collections (the indices themselves are untouched). */
export async function deleteCollection(
  userId: string,
  input: unknown,
): Promise<MutationResult<{ id: string }>> {
  const parsed = collectionIdSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { id } = parsed.data;
  const deleted = await writeTransaction((tx) =>
    tx
      .delete(collections)
      .where(and(eq(collections.id, id), eq(collections.userId, userId)))
      .returning({ id: collections.id }),
  );
  if (deleted.length === 0) return COLLECTION_NOT_FOUND;
  return { ok: true, id };
}

/** Adds an index the user can see to the end of one of their collections. Idempotent. */
export async function addToCollection(
  userId: string,
  input: unknown,
): Promise<MutationResult<{ collectionId: string; indexId: string; itemCount: number }>> {
  const parsed = collectionItemSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { collectionId, indexId } = parsed.data;

  const outcome = await writeTransaction(async (tx) => {
    if (!(await ownedCollection(tx, collectionId, userId))) return "collection_missing" as const;
    if (!(await visibleIndex(tx, indexId, { id: userId }))) return "index_missing" as const;
    if ((await appendItem(tx, collectionId, indexId)) === "full") return "full" as const;
    return visibleItemCount(tx, collectionId, userId);
  });

  if (outcome === "collection_missing") return COLLECTION_NOT_FOUND;
  if (outcome === "index_missing") return INDEX_NOT_FOUND;
  if (outcome === "full") return FULL;
  return { ok: true, collectionId, indexId, itemCount: outcome };
}

/** Removes an index from one of the user's collections. Idempotent. */
export async function removeFromCollection(
  userId: string,
  input: unknown,
): Promise<MutationResult<{ collectionId: string; indexId: string; itemCount: number }>> {
  const parsed = collectionItemSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { collectionId, indexId } = parsed.data;

  const outcome = await writeTransaction(async (tx) => {
    if (!(await ownedCollection(tx, collectionId, userId))) return null;
    const removed = await tx
      .delete(collectionItems)
      .where(
        and(eq(collectionItems.collectionId, collectionId), eq(collectionItems.indexId, indexId)),
      )
      .returning({ indexId: collectionItems.indexId });
    if (removed.length > 0) {
      await tx
        .update(collections)
        .set({ updatedAt: new Date() })
        .where(eq(collections.id, collectionId));
    }
    return visibleItemCount(tx, collectionId, userId);
  });

  if (outcome === null) return COLLECTION_NOT_FOUND;
  return { ok: true, collectionId, indexId, itemCount: outcome };
}

/**
 * Puts the items of one of the user's collections in a new order. `indexIds` must list exactly
 * the indices the collection shows the user (`getCollection(...).items`); otherwise (it changed in another window) nothing is changed
 * and the result is `conflict`.
 */
export async function reorderCollection(
  userId: string,
  input: unknown,
): Promise<MutationResult<{ collectionId: string; indexIds: string[] }>> {
  const parsed = reorderCollectionSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { collectionId, indexIds } = parsed.data;

  const outcome = await writeTransaction(async (tx) => {
    if (!(await ownedCollection(tx, collectionId, userId))) return "missing" as const;
    const current = await tx
      .select({ indexId: collectionItems.indexId })
      .from(collectionItems)
      .where(eq(collectionItems.collectionId, collectionId))
      .orderBy(asc(collectionItems.position), asc(collectionItems.addedAt));
    const shown = new Set(
      (await visibleItems(tx, [collectionId], { id: userId })).map((item) => item.id),
    );
    if (shown.size !== indexIds.length || indexIds.some((id) => !shown.has(id))) {
      return "stale" as const;
    }
    // Items the owner can no longer see (they went private) keep their relative order at the end.
    const hidden = current.map((row) => row.indexId).filter((id) => !shown.has(id));
    for (const [position, indexId] of [...indexIds, ...hidden].entries()) {
      await tx
        .update(collectionItems)
        .set({ position })
        .where(
          and(eq(collectionItems.collectionId, collectionId), eq(collectionItems.indexId, indexId)),
        );
    }
    await tx
      .update(collections)
      .set({ updatedAt: new Date() })
      .where(eq(collections.id, collectionId));
    return "ok" as const;
  });

  if (outcome === "missing") return COLLECTION_NOT_FOUND;
  if (outcome === "stale") {
    return failure("conflict", "This collection changed in the meantime. Reload and try again.");
  }
  return { ok: true, collectionId, indexIds };
}
