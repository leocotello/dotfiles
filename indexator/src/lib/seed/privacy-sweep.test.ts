/**
 * Adversarial privacy sweep on a fully seeded database.
 *
 * Two kinds of hidden things are probed through every read and mutation service of
 * `@/lib/indices`, `@/lib/social` and `@/lib/search`:
 *
 * 1. the demo account's private index, its draft and its private collection (never public);
 * 2. an example index that collected follows, likes, saves, comments, collection entries, a
 *    duplicate, notifications and the Index of the Day slot while it was public, and was then
 *    renamed and made private by its owner (the stale-relation case).
 *
 * Whatever a viewer is handed back is serialised, and must not contain the id, address, name or
 * tagline of something that viewer may not see.
 */

import { and, eq, inArray } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import {
  collectionItems,
  collections,
  comments,
  db,
  indexConstituents,
  indexFollows,
  indices,
  notifications,
  users,
} from "@/lib/db";
import { prepareDefaultTestDb } from "@/lib/db/testing";
import {
  compareIndices,
  deleteIndex,
  duplicateIndex,
  findVisibleIndexById,
  findVisibleIndexBySlug,
  getFollowedIndices,
  getFollowedIndicesSummary,
  getIndexCard,
  getIndexCsv,
  getIndexDetail,
  getIndexForEdit,
  getIndexSeries,
  getProfileFollowedIndices,
  getSavedIndices,
  getSecurityIndexMemberships,
  getSimilarIndices,
  getUserIndices,
  listIndexCards,
  publishIndex,
  saveDraft,
  setVisibility,
  updatePublishedIndex,
  type IndexListQuery,
  type MutationResult,
  type Viewer,
} from "@/lib/indices";
import { getSearchSuggestions, searchAll } from "@/lib/search";
import {
  addComment,
  addToCollection,
  createCollection,
  deleteCollection,
  deleteComment,
  getActivityFeed,
  getCollection,
  getCollectionsForIndex,
  getIndexEngagementCounts,
  getIndexOfTheDay,
  getProfile,
  getRecommendedIndices,
  getUnreadNotificationCount,
  listComments,
  listFollowers,
  listFollowing,
  listNotifications,
  listProfileFollowedIndices,
  listRecentIndicesOfTheDay,
  listUserCollections,
  markNotificationRead,
  recordIndexView,
  removeFromCollection,
  reorderCollection,
  setIndexFollow,
  setIndexLike,
  setIndexSave,
  setUserFollow,
  updateCollection,
} from "@/lib/social";

import { DEMO_STATE, runSeed, type SeedReport } from ".";

const HELM_SLUG = "women-at-the-helm";
const MARK_NAME = "Zzgate Vault Basket";
const MARK_TAGLINE = "zzgate-tagline only its owner may ever read";
const FORK_SLUG = "mallory-own-version";

interface Hidden {
  id: string;
  slug: string;
  ownerId: string;
  /** Strings that must never reach a viewer who is not the owner. */
  secrets: string[];
}

let report: SeedReport;
let demo: string;
let indexator: string;
let marina: string;
let mallory: string;
let nina: string;
let helm: Hidden;
let demoPrivate: Hidden;
let demoDraft: Hidden;
let demoCollectionId: string;
let malloryCollectionId: string;
let publicCollectionsWithHelm: string[];
let seedDate: string;

function unwrap<T extends object>(result: MutationResult<T>): { ok: true } & T {
  if (!result.ok) throw new Error(`${result.code}: ${result.error}`);
  return result;
}

async function userId(username: string): Promise<string> {
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.username, username));
  return row.id;
}

async function newUser(username: string): Promise<string> {
  const [row] = await db
    .insert(users)
    .values({ email: `${username}@test.example`, username, displayName: username })
    .returning({ id: users.id });
  return row.id;
}

function exactSlug(slug: string): string {
  return `"slug":"${slug}"`;
}

beforeAll(async () => {
  const database = await prepareDefaultTestDb();
  report = await runSeed({ db: database, log: () => {} });
  seedDate = report.indexOfTheDay.date;
  demo = report.demo.userId;
  indexator = await userId("indexator");
  marina = await userId("marina_alves");
  mallory = await newUser("mallory");
  nina = await newUser("nina");

  const [helmRow] = await db.select().from(indices).where(eq(indices.slug, HELM_SLUG));

  // While the example is public, Mallory attaches everything a user can attach to it.
  unwrap(await setIndexFollow(mallory, { indexId: helmRow.id, active: true }));
  unwrap(await setIndexLike(mallory, { indexId: helmRow.id, active: true }));
  unwrap(await setIndexSave(mallory, { indexId: helmRow.id, active: true }));
  unwrap(await addComment(mallory, { indexId: helmRow.id, body: "Following this one closely." }));
  unwrap(await setUserFollow(mallory, { userId: indexator, following: true }));
  unwrap(await setUserFollow(nina, { userId: mallory, following: true }));
  const fork = unwrap(await duplicateIndex(HELM_SLUG, mallory));
  unwrap(
    await saveDraft(mallory, { ...(await editInput(FORK_SLUG, fork)), name: "Mallory's Take" }),
  );
  unwrap(await publishIndex(mallory, { id: fork.id, visibility: "public", slug: FORK_SLUG }));
  malloryCollectionId = unwrap(
    await createCollection(mallory, {
      name: "Mallory's shelf",
      isPublic: true,
      indexId: helmRow.id,
    }),
  ).id;

  // Then its owner renames it and takes it private.
  const edit = await getIndexForEdit(HELM_SLUG, indexator);
  if (!edit) throw new Error("The example is missing.");
  unwrap(
    await updatePublishedIndex(indexator, {
      id: edit.id,
      name: MARK_NAME,
      tagline: MARK_TAGLINE,
      thesis: edit.thesis,
      category: edit.category,
      tags: edit.tags,
      icon: edit.icon,
      color: edit.color,
      benchmarkId: edit.benchmarkId,
      defaultReturnType: edit.defaultReturnType,
      eligibility: edit.eligibility,
      weightingMethod: edit.weightingMethod,
      rebalanceFrequency: edit.rebalanceFrequency,
      constituents: edit.constituents.map((member) => ({
        securityId: member.securityId,
        targetWeight: member.targetWeight,
        rationale: member.rationale,
        evidence: member.evidence,
      })),
    }),
  );
  unwrap(await setVisibility(indexator, { id: helmRow.id, visibility: "private" }));

  helm = {
    id: helmRow.id,
    slug: HELM_SLUG,
    ownerId: indexator,
    secrets: [helmRow.id, MARK_NAME, MARK_TAGLINE, exactSlug(HELM_SLUG)],
  };
  demoPrivate = {
    id: report.demo.privateIndexId,
    slug: report.demo.privateIndexSlug,
    ownerId: demo,
    secrets: [
      report.demo.privateIndexId,
      DEMO_STATE.privateIndex.name,
      exactSlug(report.demo.privateIndexSlug),
    ],
  };
  const [draftRow] = await db.select().from(indices).where(eq(indices.id, report.demo.draftId));
  demoDraft = {
    id: draftRow.id,
    slug: draftRow.slug,
    ownerId: demo,
    secrets: [draftRow.id, DEMO_STATE.draft.name, exactSlug(draftRow.slug)],
  };
  demoCollectionId = report.demo.privateCollectionId;

  const holders = await db
    .select({ id: collections.id })
    .from(collectionItems)
    .innerJoin(collections, eq(collections.id, collectionItems.collectionId))
    .where(and(eq(collectionItems.indexId, helm.id), eq(collections.isPublic, true)));
  publicCollectionsWithHelm = holders.map((row) => row.id);
}, 300_000);

/** A draft input that keeps what `duplicateIndex` copied (only the name is changed by the caller). */
async function editInput(_slug: string, fork: { id: string; slug: string }) {
  const edit = await getIndexForEdit(fork.slug, mallory);
  if (!edit) throw new Error("The duplicate is missing.");
  return {
    id: edit.id,
    name: edit.name,
    tagline: "My own selection.",
    category: edit.category,
    tags: [],
    weightingMethod: edit.weightingMethod,
    rebalanceFrequency: edit.rebalanceFrequency,
    startDate: edit.startDate,
    currency: edit.currency,
    constituents: edit.constituents
      .slice(0, 5)
      .map((member) => ({ securityId: member.securityId })),
  };
}

function hiddenFrom(viewer: Viewer): Hidden[] {
  return [helm, demoPrivate, demoDraft].filter((entry) => entry.ownerId !== viewer?.id);
}

async function securitiesOf(indexId: string): Promise<string[]> {
  const rows = await db
    .select({ securityId: indexConstituents.securityId })
    .from(indexConstituents)
    .innerJoin(indices, eq(indices.currentVersionId, indexConstituents.versionId))
    .where(eq(indices.id, indexId))
    .limit(3);
  return rows.map((row) => row.securityId);
}

const LIST_QUERIES: IndexListQuery[] = [
  { limit: 60 },
  { limit: 60, scope: "visible" },
  { limit: 60, sort: "recent", scope: "visible" },
  { limit: 60, sort: "mostFollowed" },
  { limit: 60, sort: "performance", period: "ALL" },
  { limit: 60, isExample: true, scope: "visible" },
  { limit: 60, isExample: false, scope: "visible" },
  { limit: 60, isEditorPick: true, scope: "visible" },
  { limit: 60, createdWithinDays: 30, scope: "visible" },
  { limit: 60, minConstituents: 1, maxConstituents: 100, scope: "visible" },
  { limit: 60, country: "US", scope: "visible" },
  { limit: 60, sector: "Technology", scope: "visible" },
  { q: "zzgate", scope: "visible" },
  { q: "vault basket", scope: "visible" },
  { q: "first basket", scope: "visible" },
  { q: "everyday payments", scope: "visible" },
  { q: "starter", scope: "visible" },
  { q: "demo", scope: "visible" },
  { q: "indexator", scope: "visible", limit: 60 },
];

/**
 * Everything a viewer can read, by probe name. `hidden` are the indices probed directly: by
 * default the ones the viewer may not see.
 */
async function readEverything(
  viewer: Viewer,
  hidden: Hidden[] = hiddenFrom(viewer),
): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};

  for (const target of hidden) {
    const tag = target.slug;
    out[`detail:${tag}`] = await getIndexDetail(target.slug, viewer);
    out[`card:${tag}`] = await getIndexCard(target.slug, viewer);
    out[`series:${tag}`] = await getIndexSeries(target.slug, viewer, { withBenchmark: true });
    out[`series1d:${tag}`] = await getIndexSeries(target.slug, viewer, { period: "1D" });
    out[`csv-values:${tag}`] = await getIndexCsv(target.slug, viewer, "values");
    out[`csv-constituents:${tag}`] = await getIndexCsv(target.slug, viewer, "constituents");
    out[`by-slug:${tag}`] = await findVisibleIndexBySlug(target.slug, viewer);
    out[`by-slug-upper:${tag}`] = await findVisibleIndexBySlug(
      ` ${target.slug.toUpperCase()} `,
      viewer,
    );
    out[`by-id:${tag}`] = await findVisibleIndexById(target.id, viewer);
    out[`engagement:${tag}`] = await getIndexEngagementCounts(target.id, viewer);
    out[`comments:${tag}`] = await listComments(target.id, viewer);
    out[`view:${tag}`] = (await recordIndexView(target.id, viewer)) || null;
    if (viewer) {
      out[`edit:${tag}`] = await getIndexForEdit(target.slug, viewer.id);
      out[`save-menu:${tag}`] = await getCollectionsForIndex(viewer.id, target.id);
    }
    for (const kind of ["published", "private", "drafts"] as const) {
      out[`shelf:${kind}:${tag}`] = await getUserIndices(target.ownerId, viewer, kind, {
        limit: 60,
      });
    }
    out[`owner-list:${tag}`] = await listIndexCards(
      { ownerId: target.ownerId, scope: "visible", limit: 60 },
      viewer,
    );
    out[`by-ids:${tag}`] = await listIndexCards({ ids: [target.id], scope: "visible" }, viewer);
    out[`owner-collections:${tag}`] = await listUserCollections(target.ownerId, viewer);
    for (const securityId of await securitiesOf(target.id)) {
      out[`memberships:${tag}:${securityId}`] = await getSecurityIndexMemberships(
        securityId,
        viewer,
        {
          limit: 60,
        },
      );
    }
    const [row] = await db.select().from(indices).where(eq(indices.id, target.id));
    out[`similar-to:${tag}`] = await getSimilarIndices(row, viewer, 60);
  }

  const comparison = await compareIndices(
    [...hidden.map((target) => target.slug), "ai-revolution"],
    viewer,
    { period: "ALL" },
  );
  expect(comparison.notFound.sort()).toEqual(
    hidden
      .filter((target) => target.ownerId !== viewer?.id)
      .map((target) => target.slug)
      .sort(),
  );
  out.compare = { ...comparison, notFound: [] };

  for (const [position, query] of LIST_QUERIES.entries()) {
    out[`list:${position}`] = await listIndexCards(query, viewer);
  }
  out["detail:public"] = await getIndexDetail("ai-revolution", viewer);
  out["detail:fork"] = await getIndexDetail(FORK_SLUG, viewer);
  out["csv:fork"] = await getIndexCsv(FORK_SLUG, viewer, "constituents");

  for (const person of [demo, indexator, mallory, marina, nina]) {
    const [{ username }] = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, person));
    out[`profile:${username}`] = await getProfile(username, viewer);
    out[`followers:${username}`] = await listFollowers(person, viewer, { limit: 50 });
    out[`following:${username}`] = await listFollowing(person, viewer, { limit: 50 });
    out[`profile-follows:${username}`] = await listProfileFollowedIndices(person, viewer, {
      limit: 60,
    });
    out[`raw-profile-follows:${username}`] = await getProfileFollowedIndices(person, viewer, {
      limit: 60,
    });
    out[`collections:${username}`] = await listUserCollections(person, viewer);
  }
  for (const id of [demoCollectionId, malloryCollectionId, ...publicCollectionsWithHelm]) {
    out[`collection:${id}`] = await getCollection(id, viewer);
  }

  out.recommended = await getRecommendedIndices(viewer, { limit: 60 });
  out.feed = await getActivityFeed(viewer, { limit: 50 });
  out.indexOfTheDay = await getIndexOfTheDay(seedDate, viewer);
  out.recentIndicesOfTheDay = await listRecentIndicesOfTheDay(seedDate, viewer, 30);
  out.suggestions = await getSearchSuggestions(viewer, { limit: 20 });
  for (const q of [
    "zzgate",
    "vault",
    "basket",
    "first basket",
    "payments",
    "helm",
    "reading",
    "demo",
  ]) {
    out[`search:${q}`] = { ...(await searchAll(q, viewer, { limit: 20 })), query: "" };
  }

  if (viewer) {
    out.following = await getFollowedIndices(viewer.id, { limit: 60 });
    out.saved = await getSavedIndices(viewer.id, { limit: 60 });
    out.summary = await getFollowedIndicesSummary(viewer.id);
    out.notifications = await listNotifications(viewer.id, { limit: 50 });
    out.unread = await getUnreadNotificationCount(viewer.id);
  }
  return out;
}

const NULL_PROBES = [
  "detail",
  "card",
  "series",
  "series1d",
  "csv-values",
  "csv-constituents",
  "by-slug",
  "by-slug-upper",
  "by-id",
  "engagement",
  "comments",
  "view",
  "edit",
  "save-menu",
];

function expectNoLeak(viewer: Viewer, results: Record<string, unknown>): void {
  const hidden = hiddenFrom(viewer);
  for (const [probe, value] of Object.entries(results)) {
    const [kind, tag] = probe.split(":");
    if (NULL_PROBES.includes(kind) && hidden.some((target) => target.slug === tag)) {
      expect(value, `${probe} must be null`).toBeNull();
    }
    const text = JSON.stringify(value) ?? "";
    for (const target of hidden) {
      for (const secret of target.secrets) {
        expect(text.includes(secret), `${probe} leaks ${secret}`).toBe(false);
      }
    }
    if (viewer?.id !== demo) {
      expect(text.includes(demoCollectionId), `${probe} leaks the private collection`).toBe(false);
      expect(
        text.includes(DEMO_STATE.privateCollection.name),
        `${probe} leaks the private collection's name`,
      ).toBe(false);
    }
  }
}

/** The probes whose serialised result contains `needle`. */
function probesContaining(results: Record<string, unknown>, needle: string): string[] {
  return Object.keys(results).filter((probe) =>
    (JSON.stringify(results[probe]) ?? "").includes(needle),
  );
}

describe("reads never reveal what a viewer may not see", () => {
  it("the sweep reaches the hidden data: the same probes show it to its owner", async () => {
    const asOwner = await readEverything({ id: indexator }, [helm]);
    const kinds = new Set(probesContaining(asOwner, helm.id).map((probe) => probe.split(":")[0]));
    for (const kind of [
      "detail",
      "card",
      "series",
      "by-slug",
      "by-id",
      "edit",
      "shelf",
      "owner-list",
      "by-ids",
      "memberships",
      "list",
      "compare",
      "search",
      "collection",
    ]) {
      expect(kinds.has(kind), `${kind} shows the owner their private index`).toBe(true);
    }
    expect(probesContaining(asOwner, MARK_TAGLINE).length).toBeGreaterThan(10);

    const asDemo = await readEverything({ id: demo }, [demoPrivate, demoDraft]);
    expect(probesContaining(asDemo, demoPrivate.id).length).toBeGreaterThan(10);
    expect(probesContaining(asDemo, demoDraft.id)).toEqual(
      expect.arrayContaining([`shelf:drafts:${demoDraft.slug}`, `detail:${demoDraft.slug}`]),
    );
    expect(probesContaining(asDemo, demoCollectionId)).toEqual(
      expect.arrayContaining([`collection:${demoCollectionId}`, "collections:demo"]),
    );
  });

  it("to a guest", async () => {
    expectNoLeak(null, await readEverything(null));
  });

  it("to a signed-in stranger", async () => {
    expectNoLeak({ id: nina }, await readEverything({ id: nina }));
  });

  it("to a user who followed, liked, saved, commented on, collected and duplicated the index before it went private", async () => {
    const results = await readEverything({ id: mallory });
    expectNoLeak({ id: mallory }, results);
    const summary = results.summary as Awaited<ReturnType<typeof getFollowedIndicesSummary>>;
    expect(summary.count).toBe(0);
    const shelf = await getCollection(malloryCollectionId, { id: mallory });
    expect(shelf?.itemCount).toBe(0);
    expect(shelf?.items).toEqual([]);
  });

  it("to the demo account (another user's private index) and to a follower of the demo account", async () => {
    expectNoLeak({ id: demo }, await readEverything({ id: demo }));
    expectNoLeak({ id: marina }, await readEverything({ id: marina }));
    // The demo account still sees its own private things.
    expect(await getIndexDetail(demoPrivate.slug, { id: demo })).not.toBeNull();
    expect(await getIndexDetail(demoDraft.slug, { id: demo })).not.toBeNull();
    const reading = await getCollection(demoCollectionId, { id: demo });
    expect(reading?.items.map((card) => card.slug)).toEqual(
      DEMO_STATE.privateCollection.slugs.filter((slug) => slug !== HELM_SLUG),
    );
  });

  it("keeps showing everything to the owner", async () => {
    const detail = await getIndexDetail(HELM_SLUG, { id: indexator });
    expect(detail?.name).toBe(MARK_NAME);
    expect(detail?.visibility).toBe("private");
    expect(detail?.badges).toContain("private");
    expect((await getIndexCsv(HELM_SLUG, { id: indexator }, "values"))?.content).toContain(
      "backtest",
    );
  });

  it("drops public traces of an index that went private", async () => {
    for (const viewer of [null, { id: nina }, { id: mallory }]) {
      expect((await getProfile("indexator", viewer))?.counts?.publicIndices).toBe(2);
      expect(await getIndexOfTheDay(seedDate, viewer)).toBeNull();
      const fork = await getIndexDetail(FORK_SLUG, viewer);
      expect(fork?.forkedFrom).toBeNull();
      expect(fork?.badges).not.toContain("forked");
    }
    const feed = await getActivityFeed({ id: nina }, { limit: 50 });
    const forked = feed.items.find((item) => item.index.slug === FORK_SLUG);
    expect(forked?.kind).toBe("forked");
    expect(forked?.source).toBeNull();
  });
});

describe("mutations treat what the actor may not see as not found", () => {
  it("changes nothing for a stranger or a former follower", async () => {
    const [someNotification] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(eq(notifications.userId, demo))
      .limit(1);
    const [someComment] = await db
      .select({ id: comments.id })
      .from(comments)
      .where(eq(comments.indexId, helm.id))
      .limit(1);

    for (const actor of [nina, mallory]) {
      const own = unwrap(await createCollection(actor, { name: `Probe of ${actor}` })).id;
      const outcomes: Record<string, MutationResult> = {};
      for (const target of [helm, demoPrivate, demoDraft]) {
        const tag = target.slug;
        outcomes[`follow:${tag}`] = await setIndexFollow(actor, {
          indexId: target.id,
          active: true,
        });
        outcomes[`like:${tag}`] = await setIndexLike(actor, { indexId: target.id, active: true });
        outcomes[`save:${tag}`] = await setIndexSave(actor, { indexId: target.id, active: true });
        outcomes[`comment:${tag}`] = await addComment(actor, {
          indexId: target.id,
          body: "Hello?",
        });
        outcomes[`collect-new:${tag}`] = await createCollection(actor, {
          name: "Sneaky",
          indexId: target.id,
        });
        outcomes[`collect:${tag}`] = await addToCollection(actor, {
          collectionId: own,
          indexId: target.id,
        });
        outcomes[`duplicate:${tag}`] = await duplicateIndex(target.slug, actor);
        outcomes[`visibility:${tag}`] = await setVisibility(actor, {
          id: target.id,
          visibility: "public",
        });
        outcomes[`publish:${tag}`] = await publishIndex(actor, {
          id: target.id,
          visibility: "public",
        });
        outcomes[`save-draft:${tag}`] = await saveDraft(actor, {
          id: target.id,
          name: "Taken over",
          category: "technology",
          startDate: "2024-01-02",
        });
        outcomes[`delete:${tag}`] = await deleteIndex(actor, { id: target.id });
      }
      outcomes["collection:rename"] = await updateCollection(actor, {
        id: demoCollectionId,
        name: "Mine now",
      });
      outcomes["collection:add"] = await addToCollection(actor, {
        collectionId: demoCollectionId,
        indexId: helm.id,
      });
      outcomes["collection:remove"] = await removeFromCollection(actor, {
        collectionId: demoCollectionId,
        indexId: helm.id,
      });
      outcomes["collection:reorder"] = await reorderCollection(actor, {
        collectionId: demoCollectionId,
        indexIds: [],
      });
      outcomes["collection:delete"] = await deleteCollection(actor, { id: demoCollectionId });
      outcomes["notification:read"] = await markNotificationRead(actor, {
        id: someNotification.id,
      });
      if (actor === nina) {
        outcomes["comment:delete"] = await deleteComment(actor, { commentId: someComment.id });
      }

      for (const [name, outcome] of Object.entries(outcomes)) {
        expect(outcome.ok, `${name} by ${actor}`).toBe(false);
        if (!outcome.ok) expect(outcome.code, `${name} by ${actor}`).toBe("not_found");
      }
      unwrap(await deleteCollection(actor, { id: own }));
    }

    const rows = await db
      .select({
        id: indices.id,
        status: indices.status,
        visibility: indices.visibility,
        name: indices.name,
      })
      .from(indices)
      .where(inArray(indices.id, [helm.id, demoPrivate.id, demoDraft.id]));
    expect(rows).toHaveLength(3);
    expect(rows.find((row) => row.id === helm.id)).toMatchObject({
      status: "published",
      visibility: "private",
      name: MARK_NAME,
    });
    expect(rows.find((row) => row.id === demoDraft.id)).toMatchObject({
      status: "draft",
      name: DEMO_STATE.draft.name,
    });
    const [collection] = await db
      .select({ name: collections.name })
      .from(collections)
      .where(eq(collections.id, demoCollectionId));
    expect(collection.name).toBe(DEMO_STATE.privateCollection.name);
    const strangerFollows = await db
      .select({ indexId: indexFollows.indexId })
      .from(indexFollows)
      .where(
        and(
          eq(indexFollows.userId, nina),
          inArray(indexFollows.indexId, [helm.id, demoPrivate.id, demoDraft.id]),
        ),
      );
    expect(strangerFollows).toEqual([]);
  });

  it("lets a former follower drop the stale follow without learning anything", async () => {
    const result = await setIndexFollow(mallory, { indexId: helm.id, active: false });
    expect(result).toMatchObject({ ok: false, code: "not_found" });
    const left = await db
      .select({ indexId: indexFollows.indexId })
      .from(indexFollows)
      .where(and(eq(indexFollows.userId, mallory), eq(indexFollows.indexId, helm.id)));
    expect(left).toEqual([]);
  });
});
