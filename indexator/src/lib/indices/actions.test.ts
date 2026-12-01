import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { db, indices, rateLimits } from "@/lib/db";

import {
  createDraft,
  createPublished,
  draftInput,
  seedIndexFixtures,
  type IndexFixtures,
} from "./testing";
import type { MutationResult } from "./types";

const session = vi.hoisted(() => ({ viewer: null as { id: string } | null, ip: "203.0.113.40" }));

vi.mock("@/lib/auth", async () => {
  const { rateLimit, rateLimitMessage } = await import("@/lib/auth/rate-limit");
  return { getViewer: async () => session.viewer, rateLimit, rateLimitMessage };
});
vi.mock("@/lib/auth/cookies", () => ({ getClientIp: async () => session.ip }));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
  refresh: vi.fn(),
}));

import * as actions from "./actions";

type Action = (input: never) => Promise<MutationResult>;

/** Actions a signed-out visitor may call (nothing is stored). */
const GUEST_ACTIONS = new Set(["previewIndexAction"]);

let f: IndexFixtures;
let privateIndex: { id: string; slug: string };
let draft: { id: string; slug: string };

beforeAll(async () => {
  f = await seedIndexFixtures();
  privateIndex = await createPublished(
    f,
    f.alice,
    { name: "Alice Private" },
    { visibility: "private" },
  );
  draft = await createDraft(f, f.alice, { name: "Alice Draft" });
});

beforeEach(async () => {
  session.viewer = null;
  await db.delete(rateLimits);
});

describe("index actions", () => {
  it("refuse a signed-out caller before looking at the input", async () => {
    const guarded = Object.entries(actions).filter(([name]) => !GUEST_ACTIONS.has(name));
    expect(guarded.length).toBeGreaterThanOrEqual(7);
    for (const [name, action] of guarded) {
      const result = await (action as Action)({
        id: privateIndex.id,
        slug: privateIndex.slug,
      } as never);
      expect(result, name).toMatchObject({ ok: false, code: "unauthenticated" });
    }
  });

  it("act as the session's user, whatever ids the client sends along", async () => {
    session.viewer = { id: f.bob };
    const forged = { ...draftInput(f, { name: "Bob Forged" }), ownerId: f.alice, userId: f.alice };
    const created = await actions.saveDraftAction(forged);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const [row] = await db.select().from(indices).where(eq(indices.id, created.id));
    expect(row.ownerId).toBe(f.bob);

    // Somebody else's draft and private index are "not found" through every action.
    const overwrite = await actions.saveDraftAction({ ...draftInput(f), id: draft.id });
    const outcomes: Record<string, MutationResult> = {
      overwrite,
      publish: await actions.publishIndexAction({ id: draft.id, visibility: "public" }),
      visibility: await actions.setVisibilityAction({ id: privateIndex.id, visibility: "public" }),
      update: await actions.updatePublishedIndexAction({
        ...draftInput(f),
        category: "technology",
        id: privateIndex.id,
        constituents: draftInput(f).constituents ?? [],
        weightingMethod: "equal",
        rebalanceFrequency: "quarterly",
      }),
      remove: await actions.deleteIndexAction({ id: privateIndex.id }),
      duplicate: await actions.duplicateIndexAction({ slug: privateIndex.slug }),
    };
    for (const [name, outcome] of Object.entries(outcomes)) {
      expect(outcome, name).toMatchObject({ ok: false, code: "not_found" });
    }
    const [untouched] = await db.select().from(indices).where(eq(indices.id, privateIndex.id));
    expect(untouched).toMatchObject({
      ownerId: f.alice,
      visibility: "private",
      name: "Alice Private",
    });
    const [stillDraft] = await db.select().from(indices).where(eq(indices.id, draft.id));
    expect(stillDraft).toMatchObject({ ownerId: f.alice, status: "draft", name: "Alice Draft" });
  });

  it("enforce their rate limits per user", async () => {
    session.viewer = { id: f.carol };
    for (let call = 0; call < 30; call += 1) {
      const result = await actions.duplicateIndexAction({ slug: "no-such-index" });
      expect(result).toMatchObject({ ok: false, code: "not_found" });
    }
    expect(await actions.duplicateIndexAction({ slug: "no-such-index" })).toMatchObject({
      ok: false,
      code: "rate_limited",
    });
    // Another user is not affected.
    session.viewer = { id: f.bob };
    expect(await actions.duplicateIndexAction({ slug: "no-such-index" })).toMatchObject({
      ok: false,
      code: "not_found",
    });
  });

  it("limit previews of signed-out visitors per address", async () => {
    const input = {
      constituents: draftInput(f).constituents,
      startDate: "2024-01-02",
    };
    for (let call = 0; call < 60; call += 1) {
      const result = await actions.previewIndexAction(input);
      expect(result.ok, `preview ${call}`).toBe(true);
    }
    expect(await actions.previewIndexAction(input)).toMatchObject({
      ok: false,
      code: "rate_limited",
    });
    session.ip = "203.0.113.41";
    expect((await actions.previewIndexAction(input)).ok).toBe(true);
  });
});
