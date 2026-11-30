import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { db, indexViews, indices, users } from "@/lib/db";
import type { CategorySlug } from "@/lib/domain/categories";
import { duplicateIndex, publishIndex } from "@/lib/indices/mutations";
import { createPublished, members, unwrap } from "@/lib/indices/testing";

import {
  getActivityFeed,
  getIndexViewStats,
  getRecommendedIndices,
  recordIndexView,
} from "./discovery";
import { setIndexFollow, setIndexLike, setUserFollow } from "./engagement";
import { seedSocialFixtures, type SocialFixtures } from "./testing";

let f: SocialFixtures;
const ids: Record<string, string> = {};

beforeAll(async () => {
  vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
  f = await seedSocialFixtures();
  const make = async (
    key: string,
    owner: string,
    name: string,
    symbols: string[],
    category: CategorySlug,
  ) => {
    ids[key] = (
      await createPublished(f, owner, { name, category, constituents: members(f, symbols) })
    ).id;
  };
  await make(
    "techAlice",
    f.alice,
    "Alice Chips",
    ["AAPL.XNAS", "MSFT.XNAS", "NVDA.XNAS"],
    "technology",
  );
  await make(
    "techBob",
    f.bob,
    "Bob Big Tech",
    ["AAPL.XNAS", "MSFT.XNAS", "ASML.XAMS"],
    "technology",
  );
  await make("energyBob", f.bob, "Bob Oil", ["XOM.XNYS", "SHEL.XLON"], "energy");
  await make("energyCarol", f.carol, "Carol Barrels", ["XOM.XNYS", "PETR4.BVMF"], "energy");
  await make("bankCarol", f.carol, "Carol Banks", ["JPM.XNYS", "ITUB4.BVMF"], "finance");
  await make("bankDave", f.dave, "Dave Banks", ["JPM.XNYS", "ITUB4.BVMF", "AAPL.XNAS"], "finance");
  ids.privateCarol = (
    await createPublished(
      f,
      f.carol,
      { name: "Carol Hidden", category: "technology" },
      { visibility: "private" },
    )
  ).id;
  unwrap(await setIndexLike(f.dave, { indexId: ids.bankCarol, active: true }));
});

afterAll(() => {
  vi.useRealTimers();
});

describe("recommendations", () => {
  it("gives guests a popular fallback with reasons, public indices only", async () => {
    const list = await getRecommendedIndices(null, { limit: 10 });
    expect(list.length).toBe(6);
    expect(list.every((item) => item.reason.text.length > 0)).toBe(true);
    expect(list.map((item) => item.index.id)).not.toContain(ids.privateCarol);
    expect(list[0].index.id).toBe(ids.bankCarol);
  });

  it("excludes own and followed indices and explains each pick", async () => {
    unwrap(await setIndexFollow(f.alice, { indexId: ids.energyBob, active: true }));
    unwrap(await setUserFollow(f.alice, { userId: f.dave, following: true }));
    const list = await getRecommendedIndices({ id: f.alice }, { limit: 10 });
    const byId = new Map(list.map((item) => [item.index.id, item.reason]));
    expect(byId.has(ids.techAlice)).toBe(false);
    expect(byId.has(ids.energyBob)).toBe(false);
    expect(byId.has(ids.privateCarol)).toBe(false);
    expect(byId.get(ids.bankDave)).toEqual({
      kind: "followed_creator",
      text: "Because you follow Dave Private",
    });
    expect(byId.get(ids.techBob)).toEqual({
      kind: "overlap",
      text: "Shares 2 companies with Alice Chips",
    });
    expect(byId.get(ids.energyCarol)).toEqual({
      kind: "followed_category",
      text: "Because you follow indices in Energy",
    });
    expect(list.every((item) => item.reason.text.length > 0)).toBe(true);
    expect(list[0].index.id).toBe(ids.bankDave);
  });

  it("uses onboarding interests for new users", async () => {
    const [fresh] = await db
      .insert(users)
      .values({
        email: "eve@test.example",
        username: "eve",
        displayName: "Eve",
        interests: ["finance"],
      })
      .returning({ id: users.id });
    const list = await getRecommendedIndices({ id: fresh.id }, { limit: 3 });
    expect(list[0].reason).toEqual({ kind: "interest", text: "Popular in Finance" });
    expect(list.slice(0, 2).map((item) => item.index.category)).toEqual(["finance", "finance"]);
  });
});

describe("activity feed", () => {
  it("lists what followed creators published or duplicated, newest first", async () => {
    unwrap(await setUserFollow(f.bob, { userId: f.carol, following: true }));
    vi.setSystemTime(new Date("2026-11-20T13:00:00Z"));
    const fork = unwrap(await duplicateIndex(await slugOf(ids.techAlice), f.carol));
    unwrap(await publishIndex(f.carol, { id: fork.id, visibility: "public" }));

    const feed = await getActivityFeed({ id: f.bob });
    expect(feed.items[0]).toMatchObject({
      kind: "forked",
      actor: { id: f.carol },
      index: { id: fork.id },
      source: { name: "Alice Chips" },
    });
    const names = feed.items.map((item) => item.index.name);
    expect(names).toContain("Carol Banks");
    expect(names).not.toContain("Carol Hidden");
    expect(feed.items.every((item) => item.actor.id === f.carol)).toBe(true);
    expect((await getActivityFeed(null)).items).toEqual([]);

    const first = await getActivityFeed({ id: f.bob }, { limit: 1 });
    const second = await getActivityFeed({ id: f.bob }, { limit: 1, cursor: first.nextCursor });
    expect(second.items[0].index.id).not.toBe(first.items[0].index.id);
  });
});

async function slugOf(id: string): Promise<string> {
  const [row] = await db.select({ slug: indices.slug }).from(indices).where(eq(indices.id, id));
  return row.slug;
}

describe("index views", () => {
  const viewsOn = async (indexId: string, day: string) => {
    const [row] = await db
      .select({ count: indexViews.count })
      .from(indexViews)
      .where(and(eq(indexViews.indexId, indexId), eq(indexViews.day, day)));
    return row?.count ?? 0;
  };

  it("counts per day, not the owner's views and not invisible indices", async () => {
    expect(await recordIndexView(ids.techBob, null, { day: "2026-11-19" })).toBe(true);
    expect(await recordIndexView(ids.techBob, { id: f.alice }, { day: "2026-11-19" })).toBe(true);
    expect(await recordIndexView(ids.techBob, { id: f.bob }, { day: "2026-11-19" })).toBe(false);
    expect(await recordIndexView(ids.techBob, null, { day: "2026-11-20" })).toBe(true);
    expect(await recordIndexView(ids.privateCarol, { id: f.bob }, { day: "2026-11-19" })).toBe(
      false,
    );
    expect(await recordIndexView(ids.privateCarol, { id: f.carol }, { day: "2026-11-19" })).toBe(
      false,
    );
    expect(await viewsOn(ids.techBob, "2026-11-19")).toBe(2);
    expect(await viewsOn(ids.techBob, "2026-11-20")).toBe(1);
    expect(await viewsOn(ids.privateCarol, "2026-11-19")).toBe(0);
  });

  it("totals the last 7 and 30 days for the owner only", async () => {
    await db.delete(indexViews).where(eq(indexViews.indexId, ids.techAlice));
    await db.insert(indexViews).values([
      { indexId: ids.techAlice, day: "2026-11-20", count: 3 },
      { indexId: ids.techAlice, day: "2026-11-14", count: 4 },
      { indexId: ids.techAlice, day: "2026-11-13", count: 5 },
      { indexId: ids.techAlice, day: "2026-10-22", count: 6 },
      { indexId: ids.techAlice, day: "2026-10-21", count: 7 },
      { indexId: ids.techAlice, day: "2026-11-21", count: 8 },
    ]);
    const owner = { id: f.alice };
    expect(await getIndexViewStats(ids.techAlice, owner, { day: "2026-11-20" })).toEqual({
      last7Days: 7,
      last30Days: 18,
    });
    // Without a day the clock decides: it is frozen on 2026-11-20 in this file.
    expect(await getIndexViewStats(ids.techAlice, owner)).toEqual({ last7Days: 7, last30Days: 18 });
    expect(await getIndexViewStats(ids.techAlice, { id: f.bob })).toBeNull();
    expect(await getIndexViewStats(ids.techAlice, null)).toBeNull();
    expect(await getIndexViewStats("missing", owner)).toBeNull();
    expect(await getIndexViewStats(ids.privateCarol, { id: f.carol })).toEqual({
      last7Days: 0,
      last30Days: 0,
    });
  });
});
