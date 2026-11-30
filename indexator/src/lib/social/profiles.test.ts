import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { db, users } from "@/lib/db";
import { getUserIndices } from "@/lib/indices/cards";
import { setVisibility } from "@/lib/indices/mutations";
import { getIndexDetail } from "@/lib/indices/queries";
import { createPublished, unwrap } from "@/lib/indices/testing";

import { setIndexFollow, setUserFollow } from "./engagement";
import { getProfile, listFollowers, listFollowing, listProfileFollowedIndices } from "./profiles";
import { seedSocialFixtures, type SocialFixtures } from "./testing";

let f: SocialFixtures;

beforeAll(async () => {
  vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
  f = await seedSocialFixtures();
  await db_setup();
});

afterAll(() => {
  vi.useRealTimers();
});

let carolIndex: { id: string; slug: string };
let carolLater: { id: string; slug: string };

async function db_setup() {
  await createPublished(f, f.alice, { name: "Alice One" });
  await createPublished(f, f.alice, { name: "Alice Two" });
  await createPublished(f, f.alice, { name: "Alice Private" }, { visibility: "private" });
  carolIndex = await createPublished(f, f.carol, { name: "Carol Pick" });
  carolLater = await createPublished(f, f.carol, { name: "Carol Later" });
  unwrap(await setUserFollow(f.bob, { userId: f.alice, following: true }));
  unwrap(await setUserFollow(f.carol, { userId: f.alice, following: true }));
  unwrap(await setUserFollow(f.alice, { userId: f.carol, following: true }));
  unwrap(await setUserFollow(f.dave, { userId: f.alice, following: true }));
  unwrap(await setIndexFollow(f.dave, { indexId: carolIndex.id, active: true }));
  unwrap(await setIndexFollow(f.alice, { indexId: carolIndex.id, active: true }));
  unwrap(await setIndexFollow(f.alice, { indexId: carolLater.id, active: true }));
  unwrap(await setVisibility(f.carol, { id: carolLater.id, visibility: "private" }));
}

describe("profiles", () => {
  it("shows public fields, counts and the viewer's relation", async () => {
    const asBob = await getProfile("ALICE", { id: f.bob });
    expect(asBob).toMatchObject({
      user: { id: f.alice, username: "alice", isPrivate: false },
      isSelf: false,
      isFollowing: true,
      isRestricted: false,
      counts: { followers: 3, following: 1, publicIndices: 2 },
    });
    expect((await getProfile("alice", { id: f.alice }))?.isSelf).toBe(true);
    expect((await getProfile("alice", null))?.isFollowing).toBe(false);
    expect(await getProfile("nobody", null)).toBeNull();
    expect(await getProfile("not a name!", null)).toBeNull();
  });

  it("shows only a minimal header of a private profile to others", async () => {
    const asBob = await getProfile("dave", { id: f.bob });
    expect(asBob).toMatchObject({
      isRestricted: true,
      counts: null,
      user: { bio: null, joinedAt: null },
    });
    const own = await getProfile("dave", { id: f.dave });
    expect(own).toMatchObject({ isRestricted: false, counts: { following: 1 } });
    expect(await listFollowers(f.dave, { id: f.bob })).toBeNull();
    expect(await listFollowing(f.dave, null)).toBeNull();
    expect(await listProfileFollowedIndices(f.dave, { id: f.bob })).toBeNull();
    expect((await listFollowing(f.dave, { id: f.dave }))?.items.map((item) => item.id)).toEqual([
      f.alice,
    ]);
    expect((await listProfileFollowedIndices(f.dave, { id: f.dave }))?.items).toHaveLength(1);
  });

  it("keeps a private profile's biography off the pages of its public indices", async () => {
    await db.update(users).set({ bio: "Dave's private notes." }).where(eq(users.id, f.dave));
    const { slug } = await createPublished(f, f.dave, { name: "Dave Public Index" });
    for (const viewer of [null, { id: f.bob }]) {
      const detail = await getIndexDetail(slug, viewer);
      expect(detail?.creator).toMatchObject({ username: "dave", bio: "" });
      expect(JSON.stringify(detail)).not.toContain("private notes");
    }
    expect((await getIndexDetail(slug, { id: f.dave }))?.creator.bio).toBe("Dave's private notes.");
    // A public profile's biography is part of the index page.
    await db.update(users).set({ bio: "Alice writes here." }).where(eq(users.id, f.alice));
    const [aliceIndex] = (await getUserIndices(f.alice, null, "published")).items;
    expect((await getIndexDetail(aliceIndex.slug, null))?.creator.bio).toBe("Alice writes here.");
  });

  it("lists followers newest first with the viewer's follow state, paged", async () => {
    const page = await listFollowers(f.alice, { id: f.bob }, { limit: 2 });
    expect(page?.items.map((item) => item.id)).toEqual([f.dave, f.carol]);
    expect(page?.items[0]).toMatchObject({ isPrivate: true, bio: null, isFollowing: false });
    const rest = await listFollowers(
      f.alice,
      { id: f.bob },
      { limit: 2, cursor: page?.nextCursor },
    );
    expect(rest?.items.map((item) => item.id)).toEqual([f.bob]);
    expect(rest?.items[0].isSelf).toBe(true);
    expect(rest?.nextCursor).toBeNull();
  });

  it("shows only public followed indices to others", async () => {
    const asBob = await listProfileFollowedIndices(f.alice, { id: f.bob });
    expect(asBob?.items.map((card) => card.name)).toEqual(["Carol Pick"]);
    const asCarol = await listProfileFollowedIndices(f.alice, { id: f.carol });
    expect(asCarol?.items.map((card) => card.name)).toEqual(["Carol Pick"]);
  });
});
