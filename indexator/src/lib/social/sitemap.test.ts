import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createDraft, createPublished } from "@/lib/indices/testing";

import { listSitemapEntries } from "./sitemap";
import { seedSocialFixtures, type SocialFixtures } from "./testing";

let f: SocialFixtures;

beforeAll(async () => {
  vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
  f = await seedSocialFixtures();
  await createPublished(f, f.alice, { name: "Alice Public" }, { slug: "alice-public" });
  await createPublished(f, f.alice, { name: "Alice Hidden" }, { visibility: "private" });
  await createDraft(f, f.bob, { name: "Bob Draft" });
});

afterAll(() => {
  vi.useRealTimers();
});

describe("listSitemapEntries", () => {
  it("lists only public, published indices", async () => {
    const { indices } = await listSitemapEntries();
    expect(indices.map((entry) => entry.slug)).toEqual(["alice-public"]);
    expect(indices[0].updatedAt).toBeInstanceOf(Date);
  });

  it("lists public profiles and leaves private ones out", async () => {
    const { profiles } = await listSitemapEntries();
    expect(profiles.map((entry) => entry.username)).toEqual(["alice", "bob", "carol"]);
  });
});
