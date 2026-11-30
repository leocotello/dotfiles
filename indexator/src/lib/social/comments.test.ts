import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { resetRateLimit } from "@/lib/auth";
import { createPublished, unwrap } from "@/lib/indices/testing";

import { addComment, deleteComment, listComments } from "./comments";
import { COMMENT_RATE_LIMIT } from "./schemas";
import { notificationsOf, seedSocialFixtures, type SocialFixtures } from "./testing";

let f: SocialFixtures;
let index: { id: string; slug: string };
let secret: { id: string; slug: string };

beforeAll(async () => {
  vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
  f = await seedSocialFixtures();
  index = await createPublished(f, f.alice, { name: "Talk About It" });
  secret = await createPublished(f, f.alice, { name: "Hush" }, { visibility: "private" });
});

afterAll(() => {
  vi.useRealTimers();
});

const say = async (userId: string, indexId: string, body: string, parentId?: string) => {
  await resetRateLimit(`comment:${userId}`);
  return addComment(userId, { indexId, body, ...(parentId ? { parentId } : {}) });
};

describe("adding comments", () => {
  it("trims the body and enforces 1–2000 characters", async () => {
    const added = unwrap(await say(f.bob, index.id, "   Nice basket.  \n\n\n\nReally.  "));
    expect(added.comment).toMatchObject({
      body: "Nice basket.\n\nReally.",
      parentId: null,
      author: { id: f.bob },
      canDelete: true,
      isByIndexOwner: false,
    });
    expect(await say(f.bob, index.id, "   ")).toMatchObject({ ok: false, code: "invalid" });
    expect(await say(f.bob, index.id, "x".repeat(2001))).toMatchObject({
      ok: false,
      code: "invalid",
    });
    expect((await say(f.bob, index.id, "y".repeat(2000))).ok).toBe(true);
  });

  it("is rate limited per user", async () => {
    await resetRateLimit(`comment:${f.carol}`);
    const results = [];
    for (let i = 0; i <= COMMENT_RATE_LIMIT.limit; i += 1) {
      results.push(await addComment(f.carol, { indexId: index.id, body: `Spam ${i}` }));
    }
    expect(results.slice(0, -1).every((result) => result.ok)).toBe(true);
    expect(results.at(-1)).toMatchObject({ ok: false, code: "rate_limited" });
    await resetRateLimit(`comment:${f.carol}`);
  });

  it("cannot comment on or list an index the user cannot see", async () => {
    expect(await say(f.bob, secret.id, "Hello?")).toMatchObject({ ok: false, code: "not_found" });
    expect(await listComments(secret.id, { id: f.bob })).toBeNull();
    expect(await listComments(secret.id, null)).toBeNull();
    expect((await say(f.alice, secret.id, "Note to self")).ok).toBe(true);
    expect((await listComments(secret.id, { id: f.alice }))?.total).toBe(1);
  });
});

describe("threads", () => {
  let thread: { id: string; slug: string };

  beforeAll(async () => {
    thread = await createPublished(f, f.alice, { name: "Thread Test" });
  });

  it("keeps one level of replies and notifies the right people once", async () => {
    const root = unwrap(await say(f.bob, thread.id, "Root")).comment;
    const reply = unwrap(await say(f.carol, thread.id, "Reply", root.id)).comment;
    const nested = unwrap(await say(f.alice, thread.id, "Reply to reply", reply.id)).comment;
    expect(reply.parentId).toBe(root.id);
    expect(nested.parentId).toBe(root.id);
    expect(nested.isByIndexOwner).toBe(true);
    const elsewhere = unwrap(await say(f.bob, index.id, "Elsewhere")).comment;
    expect(await say(f.bob, thread.id, "Wrong index", elsewhere.id)).toMatchObject({
      ok: false,
      code: "not_found",
    });

    const owner = (await notificationsOf(f.alice)).filter((row) => row.indexId === thread.id);
    expect(owner.map((row) => [row.type, row.actorId]).sort()).toEqual(
      [
        ["index_commented", f.bob],
        ["index_commented", f.carol],
      ].sort(),
    );
    const bob = (await notificationsOf(f.bob, "comment_replied")).filter(
      (row) => row.indexId === thread.id,
    );
    expect(bob.map((row) => row.actorId)).toEqual([f.carol]);
    const carol = (await notificationsOf(f.carol, "comment_replied")).filter(
      (row) => row.indexId === thread.id,
    );
    expect(carol.map((row) => row.actorId)).toEqual([f.alice]);
  });

  it("lists threads oldest first with paging", async () => {
    unwrap(await say(f.carol, thread.id, "Second root"));
    unwrap(await say(f.bob, thread.id, "Third root"));
    const first = await listComments(thread.id, null, { limit: 2 });
    expect(first?.threads.map((item) => item.body)).toEqual(["Root", "Second root"]);
    expect(first?.threads[0].replies.map((item) => item.body)).toEqual(["Reply", "Reply to reply"]);
    expect(first?.total).toBe(5);
    expect(first?.threads[0].canDelete).toBe(false);
    const rest = await listComments(thread.id, null, { limit: 2, cursor: first?.nextCursor });
    expect(rest?.threads.map((item) => item.body)).toEqual(["Third root"]);
    expect(rest?.nextCursor).toBeNull();
  });
});

describe("deleting", () => {
  it("lets the author and the index owner delete, nobody else", async () => {
    const mine = unwrap(await say(f.bob, index.id, "Mine")).comment;
    const other = unwrap(await say(f.carol, index.id, "Other")).comment;
    expect(await deleteComment(f.carol, { commentId: mine.id })).toMatchObject({
      ok: false,
      code: "not_found",
    });
    expect((await deleteComment(f.bob, { commentId: mine.id })).ok).toBe(true);
    expect((await deleteComment(f.bob, { commentId: mine.id })).ok).toBe(true);
    expect((await deleteComment(f.alice, { commentId: other.id })).ok).toBe(true);
    expect(await deleteComment(f.bob, { commentId: "missing" })).toMatchObject({
      ok: false,
      code: "not_found",
    });
    const bodies = (await listComments(index.id, null, { limit: 50 }))?.threads.map(
      (item) => item.body,
    );
    expect(bodies).not.toContain("Mine");
    expect(bodies).not.toContain("Other");
  });

  it("keeps a deleted comment with replies as a placeholder and removes its notifications", async () => {
    const page = await createPublished(f, f.alice, { name: "Placeholder Test" });
    const root = unwrap(await say(f.bob, page.id, "Will vanish")).comment;
    unwrap(await say(f.carol, page.id, "Still here", root.id));
    const lonelyReply = unwrap(await say(f.carol, page.id, "Gone reply", root.id)).comment;
    unwrap(await deleteComment(f.bob, { commentId: root.id }));
    unwrap(await deleteComment(f.carol, { commentId: lonelyReply.id }));

    const listed = await listComments(page.id, { id: f.bob });
    expect(listed?.threads).toHaveLength(1);
    expect(listed?.threads[0]).toMatchObject({
      id: root.id,
      isDeleted: true,
      body: null,
      author: null,
      canDelete: false,
    });
    expect(listed?.threads[0].replies.map((item) => item.body)).toEqual(["Still here"]);
    expect(listed?.total).toBe(1);
    expect(await say(f.carol, page.id, "Reply to deleted", root.id)).toMatchObject({
      ok: false,
      code: "conflict",
    });
    const ownerRows = await notificationsOf(f.alice, "index_commented");
    expect(ownerRows.some((row) => row.commentId === root.id)).toBe(false);
  });
});
