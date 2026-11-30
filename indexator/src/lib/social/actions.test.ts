import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { collections, db, indexFollows, indexViews, rateLimits, userFollows } from "@/lib/db";
import { createPublished } from "@/lib/indices/testing";

import { createCollection } from "./collections";
import { seedSocialFixtures, type SocialFixtures } from "./testing";
import type { MutationResult } from "./types";

const session = vi.hoisted(() => ({ viewer: null as { id: string } | null, ip: "203.0.113.50" }));

vi.mock("@/lib/auth", () => ({ getViewer: async () => session.viewer }));
vi.mock("@/lib/auth/cookies", () => ({ getClientIp: async () => session.ip }));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
  refresh: vi.fn(),
}));

import * as actions from "./actions";

type Action = (input: never) => Promise<MutationResult>;

/** Actions a signed-out visitor may call. */
const GUEST_ACTIONS = new Set(["recordIndexViewAction"]);

let f: SocialFixtures;
let publicIndex: { id: string; slug: string };
let privateIndex: { id: string; slug: string };
let aliceCollection: string;

beforeAll(async () => {
  f = await seedSocialFixtures();
  publicIndex = await createPublished(f, f.alice, { name: "Alice Public" });
  privateIndex = await createPublished(
    f,
    f.alice,
    { name: "Alice Private" },
    { visibility: "private" },
  );
  const created = await createCollection(f.alice, { name: "Alice's private shelf" });
  if (!created.ok) throw new Error(created.error);
  aliceCollection = created.id;
});

beforeEach(async () => {
  session.viewer = null;
  session.ip = "203.0.113.50";
  await db.delete(rateLimits);
});

describe("social actions", () => {
  it("refuse a signed-out caller", async () => {
    const guarded = Object.entries(actions).filter(([name]) => !GUEST_ACTIONS.has(name));
    expect(guarded.length).toBeGreaterThanOrEqual(15);
    const input = {
      indexId: publicIndex.id,
      active: true,
      userId: f.alice,
      following: true,
      body: "Hello",
      commentId: "c",
      id: aliceCollection,
      collectionId: aliceCollection,
      indexIds: [],
      name: "x",
    };
    for (const [name, action] of guarded) {
      const result = await (action as Action)(input as never);
      expect(result, name).toMatchObject({ ok: false, code: "unauthenticated" });
    }
    expect(await db.select().from(indexFollows)).toEqual([]);
    expect(await db.select().from(userFollows)).toEqual([]);
  });

  it("act as the session's user and reject ids of another actor in the input", async () => {
    session.viewer = { id: f.bob };
    const forged = { indexId: publicIndex.id, active: true, userId: f.carol } as never;
    expect(await actions.setIndexFollowAction(forged)).toMatchObject({
      ok: false,
      code: "invalid",
    });
    expect(
      await actions.createCollectionAction({ name: "Forged", userId: f.carol } as never),
    ).toMatchObject({ ok: false, code: "invalid" });

    expect(
      await actions.setIndexFollowAction({ indexId: publicIndex.id, active: true }),
    ).toMatchObject({
      ok: true,
      count: 1,
    });
    const follows = await db.select().from(indexFollows);
    expect(follows.map((row) => row.userId)).toEqual([f.bob]);

    // Following a user: the follower is always the session's user.
    expect(await actions.setUserFollowAction({ userId: f.alice, following: true })).toMatchObject({
      ok: true,
      followersCount: 1,
    });
    const [edge] = await db.select().from(userFollows);
    expect(edge).toMatchObject({ followerId: f.bob, followingId: f.alice });
  });

  it("answer not found for another user's private index and collection", async () => {
    session.viewer = { id: f.bob };
    const outcomes: Record<string, MutationResult> = {
      follow: await actions.setIndexFollowAction({ indexId: privateIndex.id, active: true }),
      save: await actions.setIndexSaveAction({ indexId: privateIndex.id, active: true }),
      like: await actions.setIndexLikeAction({ indexId: privateIndex.id, active: true }),
      comment: await actions.addCommentAction({ indexId: privateIndex.id, body: "Hi" }),
      menu: await actions.getCollectionsForIndexAction({ indexId: privateIndex.id }),
      create: await actions.createCollectionAction({ name: "Mine", indexId: privateIndex.id }),
      rename: await actions.updateCollectionAction({ id: aliceCollection, name: "Taken" }),
      add: await actions.addToCollectionAction({
        collectionId: aliceCollection,
        indexId: publicIndex.id,
      }),
      remove: await actions.removeFromCollectionAction({
        collectionId: aliceCollection,
        indexId: publicIndex.id,
      }),
      reorder: await actions.reorderCollectionAction({
        collectionId: aliceCollection,
        indexIds: [],
      }),
      delete: await actions.deleteCollectionAction({ id: aliceCollection }),
    };
    for (const [name, outcome] of Object.entries(outcomes)) {
      expect(outcome, name).toMatchObject({ ok: false, code: "not_found" });
    }
    const [shelf] = await db.select().from(collections).where(eq(collections.id, aliceCollection));
    expect(shelf.name).toBe("Alice's private shelf");
  });

  it("count a view once per visitor and half hour, never for a hidden index or its owner", async () => {
    const viewsOf = async (indexId: string) =>
      (await db.select().from(indexViews).where(eq(indexViews.indexId, indexId))).reduce(
        (sum, row) => sum + row.count,
        0,
      );
    expect(await actions.recordIndexViewAction({ indexId: publicIndex.id })).toEqual({
      ok: true,
      counted: true,
    });
    expect(await actions.recordIndexViewAction({ indexId: publicIndex.id })).toEqual({
      ok: true,
      counted: false,
    });
    session.ip = "203.0.113.51";
    expect((await actions.recordIndexViewAction({ indexId: publicIndex.id })).ok).toBe(true);
    expect(await viewsOf(publicIndex.id)).toBe(2);

    expect(await actions.recordIndexViewAction({ indexId: privateIndex.id })).toEqual({
      ok: true,
      counted: false,
    });
    session.viewer = { id: f.alice };
    expect(await actions.recordIndexViewAction({ indexId: publicIndex.id })).toEqual({
      ok: true,
      counted: false,
    });
    expect(await viewsOf(publicIndex.id)).toBe(2);
    expect(await viewsOf(privateIndex.id)).toBe(0);
  });

  it("enforce their rate limits per user", async () => {
    session.viewer = { id: f.carol };
    for (let call = 0; call < 60; call += 1) {
      const result = await actions.setUserFollowAction({
        userId: f.alice,
        following: call % 2 === 0,
      });
      expect(result.ok, `call ${call}`).toBe(true);
    }
    expect(await actions.setUserFollowAction({ userId: f.alice, following: true })).toMatchObject({
      ok: false,
      code: "rate_limited",
    });
    const edges = await db
      .select()
      .from(userFollows)
      .where(and(eq(userFollows.followerId, f.carol), eq(userFollows.followingId, f.alice)));
    expect(edges).toHaveLength(0);
  });
});
