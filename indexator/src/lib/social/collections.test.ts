import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { db, users } from "@/lib/db";
import { createPublished, unwrap } from "@/lib/indices/testing";

import {
  addToCollection,
  createCollection,
  deleteCollection,
  getCollection,
  getCollectionsForIndex,
  listUserCollections,
  removeFromCollection,
  reorderCollection,
  updateCollection,
} from "./collections";
import { seedSocialFixtures, type SocialFixtures } from "./testing";

let f: SocialFixtures;
let a: { id: string; slug: string };
let b: { id: string; slug: string };
let c: { id: string; slug: string };
let alicePrivate: { id: string; slug: string };
let bobPrivate: { id: string; slug: string };

beforeAll(async () => {
  vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
  f = await seedSocialFixtures();
  a = await createPublished(f, f.bob, { name: "Alpha" });
  b = await createPublished(f, f.bob, { name: "Bravo" });
  c = await createPublished(f, f.carol, { name: "Charlie" });
  alicePrivate = await createPublished(
    f,
    f.alice,
    { name: "Alice Only" },
    { visibility: "private" },
  );
  bobPrivate = await createPublished(f, f.bob, { name: "Bob Only" }, { visibility: "private" });
});

afterAll(() => {
  vi.useRealTimers();
});

describe("collections", () => {
  it("creates, renames, describes and deletes", async () => {
    const created = unwrap(
      await createCollection(f.alice, { name: "  Energy   ideas ", indexId: a.id }),
    );
    expect(created).toMatchObject({ name: "Energy ideas", isPublic: false });
    const updated = unwrap(
      await updateCollection(f.alice, {
        id: created.id,
        name: "Grid",
        description: "Wires.",
        isPublic: true,
      }),
    );
    expect(updated).toMatchObject({ name: "Grid", description: "Wires.", isPublic: true });
    expect(await updateCollection(f.bob, { id: created.id, name: "Mine" })).toMatchObject({
      ok: false,
      code: "not_found",
    });
    expect(await updateCollection(f.alice, { id: created.id })).toMatchObject({
      ok: false,
      code: "invalid",
    });
    expect(await createCollection(f.alice, { name: "" })).toMatchObject({
      ok: false,
      code: "invalid",
    });
    expect(await deleteCollection(f.bob, { id: created.id })).toMatchObject({
      ok: false,
      code: "not_found",
    });
    expect((await deleteCollection(f.alice, { id: created.id })).ok).toBe(true);
    expect(await getCollection(created.id, { id: f.alice })).toBeNull();
  });

  it("adds idempotently, removes and reorders", async () => {
    const { id } = unwrap(await createCollection(f.alice, { name: "Order" }));
    for (const index of [a, b, c, a]) {
      unwrap(await addToCollection(f.alice, { collectionId: id, indexId: index.id }));
    }
    const order = async () =>
      (await getCollection(id, { id: f.alice }))?.items.map((card) => card.name);
    expect(await order()).toEqual(["Alpha", "Bravo", "Charlie"]);
    unwrap(await reorderCollection(f.alice, { collectionId: id, indexIds: [c.id, a.id, b.id] }));
    expect(await order()).toEqual(["Charlie", "Alpha", "Bravo"]);
    expect(
      await reorderCollection(f.alice, { collectionId: id, indexIds: [c.id, a.id] }),
    ).toMatchObject({
      ok: false,
      code: "conflict",
    });
    const removed = unwrap(
      await removeFromCollection(f.alice, { collectionId: id, indexId: a.id }),
    );
    expect(removed.itemCount).toBe(2);
    expect(
      unwrap(await removeFromCollection(f.alice, { collectionId: id, indexId: a.id })).itemCount,
    ).toBe(2);
    expect(await addToCollection(f.bob, { collectionId: id, indexId: a.id })).toMatchObject({
      ok: false,
      code: "not_found",
    });
  });

  it("never lets a user add an index they cannot see", async () => {
    const { id } = unwrap(await createCollection(f.alice, { name: "Sneaky" }));
    expect(
      await addToCollection(f.alice, { collectionId: id, indexId: bobPrivate.id }),
    ).toMatchObject({
      ok: false,
      code: "not_found",
    });
    expect(
      await createCollection(f.alice, { name: "Sneaky 2", indexId: bobPrivate.id }),
    ).toMatchObject({
      ok: false,
      code: "not_found",
    });
    expect(await getCollectionsForIndex(f.alice, bobPrivate.id)).toBeNull();
  });

  it("keeps private collections to their owner and filters hidden indices out of public ones", async () => {
    const hidden = unwrap(await createCollection(f.alice, { name: "Hidden", indexId: a.id }));
    const shown = unwrap(
      await createCollection(f.alice, { name: "Shown", isPublic: true, indexId: alicePrivate.id }),
    );
    unwrap(await addToCollection(f.alice, { collectionId: shown.id, indexId: b.id }));

    expect(await getCollection(hidden.id, { id: f.bob })).toBeNull();
    expect(await getCollection(hidden.id, null)).toBeNull();

    const asBob = await getCollection(shown.id, { id: f.bob });
    expect(asBob?.items.map((card) => card.name)).toEqual(["Bravo"]);
    expect(asBob).toMatchObject({ itemCount: 1, isOwner: false, owner: { id: f.alice } });
    expect(asBob?.covers.map((cover) => cover.id)).toEqual([b.id]);
    const asAlice = await getCollection(shown.id, { id: f.alice });
    expect(asAlice?.items.map((card) => card.name)).toEqual(["Alice Only", "Bravo"]);

    const bobView = await listUserCollections(f.alice, { id: f.bob });
    expect(bobView.map((item) => item.name)).toEqual(["Shown"]);
    expect(bobView[0].itemCount).toBe(1);
    const ownView = await listUserCollections(f.alice, { id: f.alice });
    expect(ownView.map((item) => item.name)).toContain("Hidden");
  });

  it("hides every collection of a private profile from others", async () => {
    const { id } = unwrap(
      await createCollection(f.dave, { name: "Dave's", isPublic: true, indexId: c.id }),
    );
    expect(await listUserCollections(f.dave, { id: f.bob })).toEqual([]);
    expect(await getCollection(id, { id: f.bob })).toBeNull();
    expect((await getCollection(id, { id: f.dave }))?.items).toHaveLength(1);
    await db.update(users).set({ isPrivate: false }).where(eq(users.id, f.dave));
    expect(await getCollection(id, { id: f.bob })).not.toBeNull();
    await db.update(users).set({ isPrivate: true }).where(eq(users.id, f.dave));
  });

  it("tells the save menu which collections hold an index", async () => {
    const { id } = unwrap(await createCollection(f.carol, { name: "Has Alpha", indexId: a.id }));
    unwrap(await createCollection(f.carol, { name: "Empty" }));
    const menu = await getCollectionsForIndex(f.carol, a.id);
    expect(menu?.find((item) => item.id === id)).toMatchObject({
      containsIndex: true,
      itemCount: 1,
    });
    expect(menu?.find((item) => item.name === "Empty")).toMatchObject({
      containsIndex: false,
      itemCount: 0,
    });
  });
});
