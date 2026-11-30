/**
 * Hooks the index services call inside their own write transactions, so the notifications of an
 * event are committed together with it. Only statements on `tx` are awaited here.
 */

import "server-only";

import { eq } from "drizzle-orm";

import { indices, userFollows, type Index, type Transaction } from "@/lib/db";

import { dedupeKeys, notify, notifyMany } from "./notify";

/**
 * An index became visible to the public — published as public, or a published index switched to
 * public. Notifies the creator's followers once per index (`followed_creator_published`).
 * Nothing happens for a private index.
 */
export async function onIndexPublished(
  tx: Transaction,
  event: { indexId: string; ownerId: string; visibility: Index["visibility"] },
): Promise<void> {
  if (event.visibility !== "public") return;
  const followers = await tx
    .select({ id: userFollows.followerId })
    .from(userFollows)
    .where(eq(userFollows.followingId, event.ownerId));
  await notifyMany(
    tx,
    followers.map((row) => row.id),
    {
      type: "followed_creator_published",
      actorId: event.ownerId,
      indexId: event.indexId,
      dedupeKey: dedupeKeys.creatorPublished(event.indexId),
    },
  );
}

/**
 * `actorId` duplicated the index `sourceId` into the draft `forkId`. Notifies the source's
 * creator (`index_forked`), unless they duplicated their own index. The draft itself is private,
 * so the notification points at the source.
 */
export async function onIndexForked(
  tx: Transaction,
  event: { sourceId: string; forkId: string; actorId: string },
): Promise<void> {
  const [source] = await tx
    .select({ ownerId: indices.ownerId })
    .from(indices)
    .where(eq(indices.id, event.sourceId))
    .limit(1);
  if (!source) return;
  await notify(tx, source.ownerId, {
    type: "index_forked",
    actorId: event.actorId,
    indexId: event.sourceId,
    dedupeKey: dedupeKeys.indexForked(event.actorId, event.sourceId),
  });
}
