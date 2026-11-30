import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { db, indexLikes, indexOfTheDay, indexViews } from "@/lib/db";
import { createPublished } from "@/lib/indices/testing";
import { addDays } from "@/lib/utils/dates";

import { getIndexOfTheDay, setEditorialIndexOfTheDay } from "./discovery";
import { notificationsOf, seedSocialFixtures, type SocialFixtures } from "./testing";

let f: SocialFixtures;
let quiet: { id: string; slug: string };
let busy: { id: string; slug: string };
let middling: { id: string; slug: string };

const DAY = "2026-12-01";

beforeAll(async () => {
  vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
  f = await seedSocialFixtures();
  quiet = await createPublished(f, f.alice, { name: "Quiet One" });
  busy = await createPublished(f, f.bob, { name: "Busy One" });
  middling = await createPublished(f, f.carol, { name: "Middling One" });
  await createPublished(f, f.carol, { name: "Never Shown" }, { visibility: "private" });
  // Engagement inside the 7 days up to DAY: busy 2 likes + 5 views, middling 3 views.
  await db.insert(indexLikes).values([
    { userId: f.alice, indexId: busy.id, createdAt: new Date("2026-11-28T09:00:00Z") },
    { userId: f.carol, indexId: busy.id, createdAt: new Date("2026-12-01T22:00:00Z") },
    // Outside the window: before it and after it.
    { userId: f.bob, indexId: quiet.id, createdAt: new Date("2026-11-10T09:00:00Z") },
    { userId: f.carol, indexId: quiet.id, createdAt: new Date("2026-12-02T00:00:00Z") },
  ]);
  await db.insert(indexViews).values([
    { indexId: busy.id, day: "2026-11-30", count: 5 },
    { indexId: middling.id, day: "2026-11-26", count: 3 },
    { indexId: quiet.id, day: "2026-11-24", count: 50 },
  ]);
});

afterAll(() => {
  vi.useRealTimers();
});

describe("index of the day", () => {
  it("picks the most engaged public index once, even under concurrent calls", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => getIndexOfTheDay(DAY)));
    expect(new Set(results.map((result) => result?.index.id))).toEqual(new Set([busy.id]));
    expect(results[0]).toMatchObject({ date: DAY, source: "community" });
    expect(results[0]?.blurb).toBe(
      "Most community activity in the 7 days to 2026-12-01: 2 likes and 5 views.",
    );
    expect(await db.select().from(indexOfTheDay).where(eq(indexOfTheDay.date, DAY))).toHaveLength(
      1,
    );
    const featured = await notificationsOf(f.bob, "index_featured");
    expect(featured).toHaveLength(1);
    expect(featured[0]).toMatchObject({
      indexId: busy.id,
      actorId: null,
      data: { date: DAY, source: "community" },
    });
    expect((await getIndexOfTheDay(DAY, { id: f.alice }))?.index.id).toBe(busy.id);
  });

  it("does not repeat an index within 14 days", async () => {
    const next = await getIndexOfTheDay(addDays(DAY, 1));
    const third = await getIndexOfTheDay(addDays(DAY, 2));
    expect(next?.index.id).toBe(middling.id);
    expect(third?.index.id).toBe(quiet.id);
    expect(third?.blurb).toBe("Most community activity in the 7 days to 2026-12-03: 1 like.");
    expect(await getIndexOfTheDay(addDays(DAY, 3))).toBeNull();
    // Fifteen days later only the first pick is out of its cooldown.
    const later = await getIndexOfTheDay(addDays(DAY, 15));
    expect(later?.index.id).toBe(busy.id);
    expect(later?.blurb).toBe(
      "Picked from the public indices not featured in the 14 days before 2026-12-16.",
    );
  });

  it("prefers an editorial pick set for the date", async () => {
    const date = "2027-02-01";
    expect(
      await setEditorialIndexOfTheDay({ date, indexId: quiet.id, blurb: "Chosen by the editors." }),
    ).toBe(true);
    const pick = await getIndexOfTheDay(date);
    expect(pick).toMatchObject({
      source: "editorial",
      blurb: "Chosen by the editors.",
      index: { id: quiet.id },
    });
    expect(
      (await notificationsOf(f.alice, "index_featured")).some((row) => row.data?.date === date),
    ).toBe(true);
  });

  it("rejects invalid dates without reading anything", async () => {
    expect(await getIndexOfTheDay("tomorrow")).toBeNull();
    expect(await setEditorialIndexOfTheDay({ date: "2027-13-45x", indexId: quiet.id })).toBe(false);
  });
});
