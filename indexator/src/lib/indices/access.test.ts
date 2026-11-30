import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { db, indices } from "@/lib/db";

import { canEditIndex, canViewIndex, findVisibleIndexById, isPubliclyVisible } from "./access";
import {
  getIndexCard,
  getProfileFollowedIndices,
  getSecurityIndexMemberships,
  getUserIndices,
  listIndexCards,
} from "./cards";
import {
  deleteIndex,
  duplicateIndex,
  publishIndex,
  saveDraft,
  setVisibility,
  updatePublishedIndex,
} from "./mutations";
import {
  compareIndices,
  getIndexCsv,
  getIndexDetail,
  getIndexForEdit,
  getIndexSeries,
} from "./queries";
import {
  createDraft,
  createPublished,
  draftInput,
  seedIndexFixtures,
  unwrap,
  type IndexFixtures,
} from "./testing";
import type { Viewer } from "./types";

let f: IndexFixtures;
let publicIndex: { id: string; slug: string };
let privateIndex: { id: string; slug: string };
let draftIndex: { id: string; slug: string };

beforeAll(async () => {
  vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
  f = await seedIndexFixtures();
  publicIndex = await createPublished(f, f.alice, { name: "Public Basket" });
  privateIndex = await createPublished(
    f,
    f.alice,
    { name: "Private Basket" },
    { visibility: "private" },
  );
  draftIndex = await createDraft(f, f.alice, { name: "Draft Basket" });
});

afterAll(() => {
  vi.useRealTimers();
});

describe("access predicates", () => {
  it("lets the owner see everything and others only public, published indices", () => {
    const base = { ownerId: "owner" };
    const published = { ...base, visibility: "public", status: "published" } as const;
    const hidden = { ...base, visibility: "private", status: "published" } as const;
    const draft = { ...base, visibility: "public", status: "draft" } as const;
    expect(isPubliclyVisible(published)).toBe(true);
    expect(isPubliclyVisible(hidden)).toBe(false);
    expect(isPubliclyVisible(draft)).toBe(false);
    for (const index of [published, hidden, draft]) {
      expect(canViewIndex(index, { id: "owner" })).toBe(true);
      expect(canEditIndex(index, { id: "owner" })).toBe(true);
      expect(canEditIndex(index, { id: "someone" })).toBe(false);
      expect(canEditIndex(index, null)).toBe(false);
    }
    expect(canViewIndex(published, null)).toBe(true);
    expect(canViewIndex(published, { id: "someone" })).toBe(true);
    for (const index of [hidden, draft]) {
      expect(canViewIndex(index, null)).toBe(false);
      expect(canViewIndex(index, { id: "someone" })).toBe(false);
    }
  });
});

describe("access-control matrix", () => {
  const cases = () => {
    const owner: Viewer = { id: f.alice };
    const other: Viewer = { id: f.bob };
    return [
      { who: "owner", viewer: owner, kind: "public", index: publicIndex, allowed: true },
      { who: "owner", viewer: owner, kind: "private", index: privateIndex, allowed: true },
      { who: "owner", viewer: owner, kind: "draft", index: draftIndex, allowed: true },
      { who: "other user", viewer: other, kind: "public", index: publicIndex, allowed: true },
      { who: "other user", viewer: other, kind: "private", index: privateIndex, allowed: false },
      { who: "other user", viewer: other, kind: "draft", index: draftIndex, allowed: false },
      { who: "guest", viewer: null, kind: "public", index: publicIndex, allowed: true },
      { who: "guest", viewer: null, kind: "private", index: privateIndex, allowed: false },
      { who: "guest", viewer: null, kind: "draft", index: draftIndex, allowed: false },
    ] as const;
  };

  it("detail, card, series, CSV and id lookup return null for what the viewer may not see", async () => {
    for (const { who, viewer, kind, index, allowed } of cases()) {
      const label = `${who} / ${kind}`;
      const detail = await getIndexDetail(index.slug, viewer);
      const series = await getIndexSeries(index.slug, viewer, { period: "1M" });
      const constituents = await getIndexCsv(index.slug, viewer, "constituents");
      const values = await getIndexCsv(index.slug, viewer, "values");
      const byId = await findVisibleIndexById(index.id, viewer);
      const card = await getIndexCard(index.slug, viewer);
      for (const result of [detail, card, series, constituents, values, byId]) {
        expect(result !== null, label).toBe(allowed);
      }
      if (card) {
        expect(card, label).toMatchObject({ id: index.id, viewer: { isOwner: who === "owner" } });
        expect(card.stats?.asOf, label).toBe(detail?.performance?.asOf);
      }
      if (detail) {
        expect(detail.viewer.isOwner, label).toBe(who === "owner");
        expect(detail.viewer.isSignedIn, label).toBe(viewer !== null);
      }
    }
  });

  it("lists never contain another user's private index or draft", async () => {
    for (const { who, viewer, kind, index, allowed } of cases()) {
      const label = `${who} / ${kind}`;
      const everything = await listIndexCards({ scope: "visible", sort: "recent" }, viewer);
      expect(
        everything.items.some((card) => card.id === index.id),
        label,
      ).toBe(allowed);
      const byId = await listIndexCards({ scope: "visible", ids: [index.id] }, viewer);
      expect(byId.items.length === 1, label).toBe(allowed);
      const search = await listIndexCards({ scope: "visible", q: "basket" }, viewer);
      expect(
        search.items.some((card) => card.id === index.id),
        label,
      ).toBe(allowed);
      // Community feeds only ever show public, published indices — even to the owner.
      const feed = await listIndexCards({ sort: "recent" }, viewer);
      expect(
        feed.items.some((card) => card.id === index.id),
        label,
      ).toBe(kind === "public");
      const holding = await getSecurityIndexMemberships(f.sec("AAPL.XNAS"), viewer);
      expect(
        holding.some((entry) => entry.index.id === index.id),
        label,
      ).toBe(allowed);
    }
  });

  it("shelves of a creator show private indices and drafts to the owner only", async () => {
    for (const viewer of [{ id: f.alice }, { id: f.bob }, null] as Viewer[]) {
      const isOwner = viewer?.id === f.alice;
      const published = await getUserIndices(f.alice, viewer, "published");
      const hidden = await getUserIndices(f.alice, viewer, "private");
      const drafts = await getUserIndices(f.alice, viewer, "drafts");
      expect(published.items.map((card) => card.id)).toEqual([publicIndex.id]);
      expect(hidden.items.map((card) => card.id)).toEqual(isOwner ? [privateIndex.id] : []);
      expect(drafts.items.map((card) => card.id)).toEqual(isOwner ? [draftIndex.id] : []);
    }
  });

  it("compare reports invisible indices exactly like unknown ones", async () => {
    for (const { who, viewer, kind, index, allowed } of cases()) {
      const label = `${who} / ${kind}`;
      const result = await compareIndices([index.slug, "does-not-exist"], viewer);
      expect(
        result.indices.some((entry) => entry.id === index.id),
        label,
      ).toBe(allowed);
      expect(result.notFound, label).toEqual(
        allowed ? ["does-not-exist"] : [index.slug, "does-not-exist"],
      );
    }
  });

  it("only what a user can see can be duplicated", async () => {
    for (const { who, viewer, kind, index, allowed } of cases()) {
      if (!viewer) continue;
      const result = await duplicateIndex(index.slug, viewer.id);
      expect(result.ok, `${who} / ${kind}`).toBe(allowed);
      if (!result.ok) expect(result.code).toBe("not_found");
      else await deleteIndex(viewer.id, { id: result.id });
    }
  });

  it("the edit payload exists for the owner only", async () => {
    for (const index of [publicIndex, privateIndex, draftIndex]) {
      expect(await getIndexForEdit(index.slug, f.alice)).toMatchObject({ id: index.id });
      expect(await getIndexForEdit(index.slug, f.bob)).toBeNull();
    }
  });

  it("mutations on someone else's index answer not found and change nothing", async () => {
    const before = await db.select().from(indices).where(eq(indices.ownerId, f.alice));
    const update = { ...draftInput(f, { name: "Hijacked" }), weightingMethod: "equal" as const };
    const attempts = [
      await saveDraft(f.bob, { ...draftInput(f, { name: "Hijacked" }), id: draftIndex.id }),
      await publishIndex(f.bob, { id: draftIndex.id, visibility: "public" }),
      await updatePublishedIndex(f.bob, {
        ...update,
        id: publicIndex.id,
        rebalanceFrequency: "monthly",
      }),
      await updatePublishedIndex(f.bob, {
        ...update,
        id: privateIndex.id,
        rebalanceFrequency: "monthly",
      }),
      await setVisibility(f.bob, { id: privateIndex.id, visibility: "public" }),
      await deleteIndex(f.bob, { id: publicIndex.id }),
      await deleteIndex(f.bob, { id: privateIndex.id }),
    ];
    for (const result of attempts) expect(result).toMatchObject({ ok: false, code: "not_found" });
    const after = await db.select().from(indices).where(eq(indices.ownerId, f.alice));
    expect(after).toEqual(before);
  });
});

describe("attribution and counts respect visibility", () => {
  it("hides a private source and does not count private forks for others", async () => {
    const source = await createPublished(f, f.alice, { name: "Fork Source" });
    const fork = unwrap(await duplicateIndex(source.slug, f.bob));
    expect((await getIndexDetail(fork.slug, { id: f.bob }))?.forkedFrom).toMatchObject({
      slug: source.slug,
      name: "Fork Source",
      creator: { username: "alice" },
    });

    // Bob's fork is a private draft: Alice and guests do not see it counted.
    expect((await getIndexDetail(source.slug, { id: f.alice }))?.counts.forks).toBe(0);
    expect((await getIndexDetail(source.slug, null))?.counts.forks).toBe(0);
    expect((await getIndexDetail(source.slug, { id: f.bob }))?.counts.forks).toBe(1);

    unwrap(await publishIndex(f.bob, { id: fork.id, visibility: "public" }));
    expect((await getIndexDetail(source.slug, null))?.counts.forks).toBe(1);

    // The source goes private: the fork keeps its link, but only Alice is told what it points at.
    unwrap(await setVisibility(f.alice, { id: source.id, visibility: "private" }));
    const [row] = await db.select().from(indices).where(eq(indices.id, fork.id));
    expect(row.forkedFromId).toBe(source.id);
    expect((await getIndexDetail(fork.slug, { id: f.bob }))?.forkedFrom).toBeNull();
    expect((await getIndexDetail(fork.slug, null))?.forkedFrom).toBeNull();
    expect((await getIndexDetail(fork.slug, { id: f.alice }))?.forkedFrom?.slug).toBe(source.slug);
    expect((await getIndexDetail(fork.slug, null))?.badges).not.toContain("forked");
  });

  it("a followed index that goes private disappears from the follower's lists", async () => {
    const { indexFollows } = await import("@/lib/db");
    const followed = await createPublished(f, f.alice, { name: "Followed Then Hidden" });
    await db.insert(indexFollows).values({ userId: f.bob, indexId: followed.id });
    const listed = async (viewer: Viewer) =>
      (await getProfileFollowedIndices(f.bob, viewer)).items.map((card) => card.id);
    expect(await listed({ id: f.bob })).toContain(followed.id);
    expect(await listed(null)).toContain(followed.id);

    unwrap(await setVisibility(f.alice, { id: followed.id, visibility: "private" }));
    expect(await listed({ id: f.bob })).not.toContain(followed.id);
    expect(await listed(null)).not.toContain(followed.id);
    expect(await listed({ id: f.alice })).toContain(followed.id);
  });
});
