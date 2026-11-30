import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { db, indexFollows } from "@/lib/db";
import { duplicateIndex, setVisibility } from "@/lib/indices/mutations";
import { createDraft, createPublished, unwrap } from "@/lib/indices/testing";

import {
  getIndexEngagementCounts,
  setIndexFollow,
  setIndexLike,
  setIndexSave,
  setUserFollow,
} from "./engagement";
import {
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./notifications";
import {
  notificationsOf,
  seedSocialFixtures,
  setPreferences,
  type SocialFixtures,
} from "./testing";

let f: SocialFixtures;
let publicIndex: { id: string; slug: string };
let privateIndex: { id: string; slug: string };
let draft: { id: string; slug: string };

beforeAll(async () => {
  vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
  f = await seedSocialFixtures();
  publicIndex = await createPublished(f, f.alice, { name: "Clean Grid" });
  privateIndex = await createPublished(
    f,
    f.alice,
    { name: "Secret Basket" },
    { visibility: "private" },
  );
  draft = await createDraft(f, f.alice, { name: "Half Done" });
});

afterAll(() => {
  vi.useRealTimers();
});

describe("index reactions", () => {
  it("are idempotent and return the new state and count", async () => {
    const on = unwrap(await setIndexLike(f.bob, { indexId: publicIndex.id, active: true }));
    const again = unwrap(await setIndexLike(f.bob, { indexId: publicIndex.id, active: true }));
    expect(on).toMatchObject({ active: true, count: 1, kind: "like" });
    expect(again).toMatchObject({ active: true, count: 1 });
    unwrap(await setIndexLike(f.carol, { indexId: publicIndex.id, active: true }));

    const off = unwrap(await setIndexLike(f.bob, { indexId: publicIndex.id, active: false }));
    const offAgain = unwrap(await setIndexLike(f.bob, { indexId: publicIndex.id, active: false }));
    expect(off).toMatchObject({ active: false, count: 1 });
    expect(offAgain).toMatchObject({ active: false, count: 1 });
  });

  it("keeps follows, saves and likes apart in the counts", async () => {
    unwrap(await setIndexFollow(f.bob, { indexId: publicIndex.id, active: true }));
    unwrap(await setIndexSave(f.bob, { indexId: publicIndex.id, active: true }));
    unwrap(await setIndexSave(f.carol, { indexId: publicIndex.id, active: true }));
    expect(await getIndexEngagementCounts(publicIndex.id, null)).toEqual({
      followers: 1,
      likes: 1,
      saves: 2,
      comments: 0,
    });
  });

  it("refuses private indices and drafts of others as not found", async () => {
    for (const target of [privateIndex, draft]) {
      for (const toggle of [setIndexFollow, setIndexSave, setIndexLike]) {
        const result = await toggle(f.bob, { indexId: target.id, active: true });
        expect(result).toMatchObject({ ok: false, code: "not_found" });
      }
      expect(await getIndexEngagementCounts(target.id, { id: f.bob })).toBeNull();
    }
    expect(
      unwrap(await setIndexSave(f.alice, { indexId: privateIndex.id, active: true })).count,
    ).toBe(1);
  });

  it("rejects invalid input", async () => {
    expect(await setIndexLike(f.bob, { indexId: publicIndex.id })).toMatchObject({
      ok: false,
      code: "invalid",
    });
    expect(await setIndexLike(f.bob, null)).toMatchObject({ ok: false, code: "invalid" });
  });

  it("removes a follow even after the index went private, reporting not found", async () => {
    const index = await createPublished(f, f.alice, { name: "Going Dark" });
    unwrap(await setIndexFollow(f.carol, { indexId: index.id, active: true }));
    unwrap(await setVisibility(f.alice, { id: index.id, visibility: "private" }));
    const result = await setIndexFollow(f.carol, { indexId: index.id, active: false });
    expect(result).toMatchObject({ ok: false, code: "not_found" });
    expect(
      await db.select().from(indexFollows).where(eq(indexFollows.indexId, index.id)),
    ).toHaveLength(0);
  });
});

describe("notifications of reactions", () => {
  it("creates one notification for like → unlike → like, none for self-actions or saves", async () => {
    const index = await createPublished(f, f.alice, { name: "Dedup Check" });
    for (const active of [true, false, true, false, true]) {
      unwrap(await setIndexLike(f.carol, { indexId: index.id, active }));
    }
    unwrap(await setIndexLike(f.alice, { indexId: index.id, active: true }));
    unwrap(await setIndexFollow(f.alice, { indexId: index.id, active: true }));
    unwrap(await setIndexSave(f.carol, { indexId: index.id, active: true }));
    const rows = (await notificationsOf(f.alice)).filter((row) => row.indexId === index.id);
    expect(rows.map((row) => [row.type, row.actorId])).toEqual([["index_liked", f.carol]]);
  });

  it("respects the recipient's preferences", async () => {
    const index = await createPublished(f, f.bob, { name: "Bob Quiet" });
    await setPreferences(f.bob, { notifications: { index_followed: false } });
    unwrap(await setIndexFollow(f.carol, { indexId: index.id, active: true }));
    unwrap(await setIndexLike(f.carol, { indexId: index.id, active: true }));
    const types = (await notificationsOf(f.bob))
      .filter((row) => row.indexId === index.id)
      .map((row) => row.type);
    expect(types).toEqual(["index_liked"]);
    await setPreferences(f.bob, {});
  });
});

describe("following users", () => {
  it("refuses yourself and unknown users", async () => {
    expect(await setUserFollow(f.bob, { userId: f.bob, following: true })).toMatchObject({
      ok: false,
      code: "invalid",
    });
    expect(await setUserFollow(f.bob, { userId: "nobody", following: true })).toMatchObject({
      ok: false,
      code: "not_found",
    });
  });

  it("is idempotent, counts followers and notifies once", async () => {
    for (const following of [true, true, false, true]) {
      unwrap(await setUserFollow(f.carol, { userId: f.dave, following }));
    }
    const state = unwrap(await setUserFollow(f.bob, { userId: f.dave, following: true }));
    expect(state).toEqual({ ok: true, userId: f.dave, following: true, followersCount: 2 });
    const rows = await notificationsOf(f.dave, "new_follower");
    expect(rows.map((row) => row.actorId).sort()).toEqual([f.bob, f.carol].sort());
  });
});

describe("hooks from the index services", () => {
  it("notifies followers once when a creator's index becomes public", async () => {
    unwrap(await setUserFollow(f.bob, { userId: f.carol, following: true }));
    const shown = await createPublished(f, f.carol, { name: "Carol Public" });
    const hidden = await createPublished(
      f,
      f.carol,
      { name: "Carol Hidden" },
      { visibility: "private" },
    );
    const published = async () =>
      (await notificationsOf(f.bob, "followed_creator_published")).map((row) => row.indexId);
    expect(await published()).toEqual([shown.id]);

    unwrap(await setVisibility(f.carol, { id: hidden.id, visibility: "public" }));
    unwrap(await setVisibility(f.carol, { id: hidden.id, visibility: "private" }));
    unwrap(await setVisibility(f.carol, { id: hidden.id, visibility: "public" }));
    expect((await published()).sort()).toEqual([shown.id, hidden.id].sort());
  });

  it("notifies the source's creator of a duplicate, but not for their own", async () => {
    unwrap(await duplicateIndex(publicIndex.slug, f.carol));
    unwrap(await duplicateIndex(publicIndex.slug, f.carol));
    unwrap(await duplicateIndex(publicIndex.slug, f.alice));
    const rows = await notificationsOf(f.alice, "index_forked");
    expect(rows.map((row) => [row.actorId, row.indexId])).toEqual([[f.carol, publicIndex.id]]);
  });
});

describe("reading notifications", () => {
  it("lists newest first with actor and index summaries, and marks read", async () => {
    const page = await listNotifications(f.alice);
    expect(page.items.length).toBeGreaterThan(0);
    const fork = page.items.find((item) => item.type === "index_forked");
    expect(fork).toMatchObject({
      actor: { id: f.carol, username: "carol" },
      index: { id: publicIndex.id, slug: publicIndex.slug, name: "Clean Grid" },
      href: `/i/${publicIndex.slug}`,
      isRead: false,
    });
    expect(fork?.message).toBe("Carol created their own version of Clean Grid");

    const unread = await getUnreadNotificationCount(f.alice);
    expect(unread).toBe(page.items.length);
    const marked = unwrap(await markNotificationRead(f.alice, { id: page.items[0].id }));
    expect(marked.unreadCount).toBe(unread - 1);
    expect(await markNotificationRead(f.bob, { id: page.items[1].id })).toMatchObject({
      ok: false,
      code: "not_found",
    });
    unwrap(await markAllNotificationsRead(f.alice));
    expect(await getUnreadNotificationCount(f.alice)).toBe(0);
  });

  it("pages with a cursor", async () => {
    const first = await listNotifications(f.alice, { limit: 2 });
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    const second = await listNotifications(f.alice, { limit: 50, cursor: first.nextCursor });
    const ids = [...first.items, ...second.items].map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(second.nextCursor).toBeNull();
  });

  it("hides notifications about indices the recipient can no longer see", async () => {
    const index = await createPublished(f, f.carol, { name: "Carol Later Private" });
    expect(
      (await listNotifications(f.bob, { limit: 50 })).items.some(
        (item) => item.index?.id === index.id,
      ),
    ).toBe(true);
    const before = await getUnreadNotificationCount(f.bob);
    unwrap(await setVisibility(f.carol, { id: index.id, visibility: "private" }));
    expect(
      (await listNotifications(f.bob, { limit: 50 })).items.some(
        (item) => item.index?.id === index.id,
      ),
    ).toBe(false);
    expect(await getUnreadNotificationCount(f.bob)).toBe(before - 1);
  });
});
