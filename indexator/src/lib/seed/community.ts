/**
 * The sample community (`content.ts`), written through the social services so counters and
 * notifications stay consistent. Every step is idempotent: reactions and follows take the wanted
 * state, comments are matched by (index, author, body), collections by (owner, name), and view
 * counters are only inserted for days that have none.
 */

import { and, eq, isNull } from "drizzle-orm";

import { resetRateLimit } from "@/lib/auth/rate-limit";
import { collections, comments, indexViews, type Database } from "@/lib/db";
import {
  addComment,
  addToCollection,
  createCollection,
  setIndexReaction,
  setUserFollow,
} from "@/lib/social";
import { addDays, toISODate } from "@/lib/utils/dates";

import { COMMENTS, ENGAGEMENT, PUBLIC_COLLECTIONS, USER_FOLLOWS } from "./content";
import { expectOk } from "./examples";
import { required, type AccountIds, type ExampleIds } from "./types";

/** Sample accounts that take part in the community (the demo account is seeded separately). */
const COMMUNITY_MEMBERS = [
  "indexator",
  "marina_alves",
  "theo_lindqvist",
  "priya_raman",
  "orbital_dan",
  "gridwatcher",
  "helix_notes",
  "steel_and_steam",
  "ada_quant",
] as const;

/** Days of view counters, ending today. */
export const VIEW_HISTORY_DAYS = 7;

/** Deterministic 32-bit FNV-1a hash, for varied but repeatable numbers. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value;
}

/** Posts a comment unless the same author already wrote the same body there; returns its id. */
export async function ensureComment(
  db: Database,
  userId: string,
  input: { indexId: string; body: string; parentId?: string },
): Promise<string> {
  const [existing] = await db
    .select({ id: comments.id })
    .from(comments)
    .where(
      and(
        eq(comments.indexId, input.indexId),
        eq(comments.userId, userId),
        eq(comments.body, input.body),
        isNull(comments.deletedAt),
      ),
    )
    .limit(1);
  if (existing) return existing.id;
  // The seed posts far more than a person could in a minute; the limiter is for people.
  await resetRateLimit(`comment:${userId}`);
  const result = expectOk(await addComment(userId, input), `comment on ${input.indexId}`);
  return result.comment.id;
}

/** Creates a collection unless the owner already has one with that name, then adds the indices. */
export async function ensureCollection(
  db: Database,
  userId: string,
  input: { name: string; description: string; isPublic: boolean; indexIds: readonly string[] },
): Promise<string> {
  const [existing] = await db
    .select({ id: collections.id })
    .from(collections)
    .where(and(eq(collections.userId, userId), eq(collections.name, input.name)))
    .limit(1);
  const id =
    existing?.id ??
    expectOk(
      await createCollection(userId, {
        name: input.name,
        description: input.description,
        isPublic: input.isPublic,
      }),
      `collection "${input.name}"`,
    ).id;
  for (const indexId of input.indexIds) {
    expectOk(
      await addToCollection(userId, { collectionId: id, indexId }),
      `collection "${input.name}"`,
    );
  }
  return id;
}

export interface CommunitySeedReport {
  userFollows: number;
  reactions: number;
  comments: number;
  collections: number;
  viewDays: number;
}

/**
 * Follows between sample accounts, follows / likes / saves on the examples (`ENGAGEMENT`, spread
 * over the members in a rotating order), comments with replies, public collections and a week of
 * per-day view counters (`now`'s UTC day and the six before it).
 */
export async function seedCommunity(
  db: Database,
  accounts: AccountIds,
  examples: ExampleIds,
  ownerOf: ReadonlyMap<string, string>,
  now: Date,
): Promise<CommunitySeedReport> {
  const account = (username: string) => required(accounts, username, "sample account");
  const example = (slug: string) => required(examples, slug, "example index");

  for (const [follower, followed] of USER_FOLLOWS) {
    expectOk(
      await setUserFollow(account(follower), { userId: account(followed), following: true }),
      `${follower} follows ${followed}`,
    );
  }

  let reactions = 0;
  const slugs = [...examples.keys()].sort();
  for (const [position, slug] of slugs.entries()) {
    const plan = ENGAGEMENT[slug];
    if (!plan) continue;
    const indexId = example(slug);
    const owner = required(ownerOf, slug, "example owner");
    const members = COMMUNITY_MEMBERS.map(account).filter((id) => id !== owner);
    const rotated = [
      ...members.slice(position % members.length),
      ...members.slice(0, position % members.length),
    ];
    const kinds = [
      ["follow", plan.follows],
      ["like", plan.likes],
      ["save", plan.saves],
    ] as const;
    for (const [kind, total] of kinds) {
      // Each kind starts at a different member so the same few accounts do not do everything.
      const offset = kind === "follow" ? 0 : kind === "like" ? 2 : 4;
      for (let n = 0; n < Math.min(total, rotated.length); n += 1) {
        const userId = rotated[(n + offset) % rotated.length];
        expectOk(
          await setIndexReaction(userId, kind, { indexId, active: true }),
          `${kind} on ${slug}`,
        );
        reactions += 1;
      }
    }
  }

  let commentCount = 0;
  for (const [slug, thread] of Object.entries(COMMENTS)) {
    const indexId = example(slug);
    for (const comment of thread) {
      const parentId = await ensureComment(db, account(comment.author), {
        indexId,
        body: comment.body,
      });
      commentCount += 1;
      for (const reply of comment.replies ?? []) {
        await ensureComment(db, account(reply.author), { indexId, body: reply.body, parentId });
        commentCount += 1;
      }
    }
  }

  for (const collection of PUBLIC_COLLECTIONS) {
    await ensureCollection(db, account(collection.owner), {
      name: collection.name,
      description: collection.description,
      isPublic: true,
      indexIds: collection.slugs.map(example),
    });
  }

  const today = toISODate(now);
  const rows: (typeof indexViews.$inferInsert)[] = [];
  for (const slug of slugs) {
    const plan = ENGAGEMENT[slug];
    const base = 4 + (plan ? plan.follows * 5 + plan.likes * 2 : 0);
    for (let back = 0; back < VIEW_HISTORY_DAYS; back += 1) {
      const day = addDays(today, -back);
      rows.push({
        indexId: example(slug),
        day,
        count: base + (hash(`${slug}:${day}`) % (base + 1)),
      });
    }
  }
  await db.insert(indexViews).values(rows).onConflictDoNothing();

  return {
    userFollows: USER_FOLLOWS.length,
    reactions,
    comments: commentCount,
    collections: PUBLIC_COLLECTIONS.length,
    viewDays: rows.length,
  };
}
