/**
 * The shared demo account's own state (`DEMO_STATE`): followed, saved and liked examples, two
 * followed creators and two followers, one question with a reply, a private published index, a
 * draft and a private collection. Its only unread notifications are the two new followers and the
 * reply, so the bell shows a realistic handful.
 */

import { and, eq, type SQL } from "drizzle-orm";

import { indices, type Database } from "@/lib/db";
import { DEMO_USERNAME } from "@/lib/domain/sample-accounts";
import { publishIndex, saveDraft } from "@/lib/indices";
import { setIndexReaction, setUserFollow } from "@/lib/social";

import { ensureCollection, ensureComment } from "./community";
import { DEMO_STATE } from "./content";
import { expectOk } from "./examples";
import { requireSecurityIds } from "./reference";
import { required, type AccountIds, type ExampleIds } from "./types";

export interface DemoSeedReport {
  userId: string;
  privateIndexId: string;
  privateIndexSlug: string;
  draftId: string;
  privateCollectionId: string;
}

async function findIndex(db: Database, where: SQL | undefined) {
  const [row] = await db
    .select({
      id: indices.id,
      slug: indices.slug,
      status: indices.status,
      ownerId: indices.ownerId,
    })
    .from(indices)
    .where(where)
    .limit(1);
  return row ?? null;
}

function ownedIndex(db: Database, ownerId: string, name: string) {
  return findIndex(db, and(eq(indices.ownerId, ownerId), eq(indices.name, name)));
}

export async function seedDemoAccount(
  db: Database,
  accounts: AccountIds,
  examples: ExampleIds,
): Promise<DemoSeedReport> {
  const account = (username: string) => required(accounts, username, "sample account");
  const example = (slug: string) => required(examples, slug, "example index");
  const demo = account(DEMO_USERNAME);

  for (const [kind, slugs] of [
    ["follow", DEMO_STATE.followsIndices],
    ["save", DEMO_STATE.savesIndices],
    ["like", DEMO_STATE.likesIndices],
  ] as const) {
    for (const slug of slugs) {
      expectOk(
        await setIndexReaction(demo, kind, { indexId: example(slug), active: true }),
        `demo ${kind} ${slug}`,
      );
    }
  }
  for (const username of DEMO_STATE.followsUsers) {
    expectOk(
      await setUserFollow(demo, { userId: account(username), following: true }),
      `demo follows ${username}`,
    );
  }
  for (const username of DEMO_STATE.followedBy) {
    expectOk(
      await setUserFollow(account(username), { userId: demo, following: true }),
      `${username} follows demo`,
    );
  }

  const { question } = DEMO_STATE;
  const questionId = await ensureComment(db, demo, {
    indexId: example(question.slug),
    body: question.body,
  });
  await ensureComment(db, account(question.reply.author), {
    indexId: example(question.slug),
    body: question.reply.body,
    parentId: questionId,
  });

  const spec = DEMO_STATE.privateIndex;
  // Everyone who uses the demo login can rename or delete its indices: the address identifies the
  // seeded basket first, the name a half-finished one from an interrupted run.
  const atSlug = await findIndex(db, eq(indices.slug, spec.slug));
  let basket =
    atSlug?.ownerId === demo && atSlug.status === "published"
      ? atSlug
      : await ownedIndex(db, demo, spec.name);
  if (!basket || basket.status === "draft") {
    const ids = await requireSecurityIds(db, spec.symbols);
    const draft = expectOk(
      await saveDraft(demo, {
        ...(basket ? { id: basket.id } : {}),
        name: spec.name,
        tagline: spec.tagline,
        category: spec.category,
        tags: ["large-caps", "starter"],
        weightingMethod: "equal",
        rebalanceFrequency: "annual",
        startDate: spec.startDate,
        currency: "USD",
        benchmarkId: "sp500",
        constituents: spec.symbols.map((symbol) => ({
          securityId: required(ids, symbol, "security"),
        })),
      }),
      "demo private index (saveDraft)",
    );
    const published = expectOk(
      await publishIndex(demo, {
        id: draft.id,
        visibility: "private",
        slug: atSlug ? undefined : spec.slug,
      }),
      "demo private index (publishIndex)",
    );
    basket = { id: published.id, slug: published.slug, status: "published", ownerId: demo };
  }

  const draftSpec = DEMO_STATE.draft;
  let draft = await ownedIndex(db, demo, draftSpec.name);
  if (!draft) {
    const ids = await requireSecurityIds(db, draftSpec.symbols);
    const saved = expectOk(
      await saveDraft(demo, {
        name: draftSpec.name,
        tagline: draftSpec.tagline,
        category: draftSpec.category,
        tags: ["payments"],
        weightingMethod: "equal",
        rebalanceFrequency: "quarterly",
        startDate: draftSpec.startDate,
        currency: "USD",
        benchmarkId: "sp500",
        constituents: draftSpec.symbols.map((symbol) => ({
          securityId: required(ids, symbol, "security"),
        })),
      }),
      "demo draft",
    );
    draft = { id: saved.id, slug: saved.slug, status: "draft", ownerId: demo };
  }

  const collection = DEMO_STATE.privateCollection;
  const privateCollectionId = await ensureCollection(db, demo, {
    name: collection.name,
    description: collection.description,
    isPublic: false,
    indexIds: collection.slugs.map(example),
  });

  return {
    userId: demo,
    privateIndexId: basket.id,
    privateIndexSlug: basket.slug,
    draftId: draft.id,
    privateCollectionId,
  };
}
