/**
 * Discovery: recommendations, the activity feed of followed creators, view counting and the
 * Index of the Day.
 */

import "server-only";

import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lt,
  lte,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";

import {
  comments,
  db,
  indexConstituents,
  indexFollows,
  indexLikes,
  indexOfTheDay,
  indexSaves,
  indexViews,
  indices,
  userFollows,
  users,
  type DbExecutor,
} from "@/lib/db";
import { categoryName } from "@/lib/domain/categories";
import type { IndexOfTheDaySource } from "@/lib/domain/notifications";
import type { ISODate } from "@/lib/engine";
import { listIndexCards, publiclyVisible, visibleToViewer } from "@/lib/indices";
import { requestTime } from "@/lib/indices/request-time";
import { withWriteLock, writeTransaction } from "@/lib/indices/write-lock";
import { addDays, isISODate, toISODate } from "@/lib/utils/dates";

import { cardsInOrder } from "./collections";
import {
  decodeCursor,
  encodeCursor,
  pageSize,
  toUserSummary,
  userSummaryColumns,
} from "./internal";
import { dedupeKeys, notify } from "./notify";
import type {
  ActivityItem,
  ActivityPage,
  IndexCardData,
  IndexOfTheDay,
  IndexViewStats,
  Recommendation,
  RecommendationReasonKind,
  Viewer,
} from "./types";

const DAY_MS = 86_400_000;

/* --------------------------------- index views --------------------------------- */

/**
 * Counts one view of an index for `day` (UTC, default today). Views by the owner and views of an
 * index the viewer cannot see are not counted. Returns whether the view was counted.
 */
export async function recordIndexView(
  indexId: string,
  viewer: Viewer,
  options: { day?: ISODate } = {},
): Promise<boolean> {
  await requestTime();
  const [index] = await db
    .select({ ownerId: indices.ownerId })
    .from(indices)
    .where(and(eq(indices.id, indexId), visibleToViewer(viewer)))
    .limit(1);
  if (!index || index.ownerId === viewer?.id) return false;
  const day = options.day ?? toISODate(new Date());
  if (!isISODate(day)) return false;
  await withWriteLock(() =>
    db
      .insert(indexViews)
      .values({ indexId, day, count: 1 })
      .onConflictDoUpdate({
        target: [indexViews.indexId, indexViews.day],
        set: { count: sql`${indexViews.count} + 1` },
      }),
  );
  return true;
}

/**
 * How often an index was viewed in the 7 and 30 days ending on `day` (UTC, default today), for its
 * owner's statistics. `null` for anyone but the owner: view counts are not public.
 */
export async function getIndexViewStats(
  indexId: string,
  viewer: Viewer,
  options: { day?: ISODate } = {},
): Promise<IndexViewStats | null> {
  await requestTime();
  if (!viewer) return null;
  const [index] = await db
    .select({ ownerId: indices.ownerId })
    .from(indices)
    .where(eq(indices.id, indexId))
    .limit(1);
  if (!index || index.ownerId !== viewer.id) return null;
  const day = options.day ?? toISODate(new Date());
  if (!isISODate(day)) return null;
  const weekStart = addDays(day, -6);
  const [row] = await db
    .select({
      last7Days: sql<number>`coalesce(sum(case when ${indexViews.day} >= ${weekStart} then ${indexViews.count} else 0 end), 0)`,
      last30Days: sql<number>`coalesce(sum(${indexViews.count}), 0)`,
    })
    .from(indexViews)
    .where(
      and(
        eq(indexViews.indexId, indexId),
        gte(indexViews.day, addDays(day, -29)),
        lte(indexViews.day, day),
      ),
    );
  return { last7Days: Number(row?.last7Days ?? 0), last30Days: Number(row?.last30Days ?? 0) };
}

/* ------------------------------- recommendations ------------------------------- */

interface Candidate {
  id: string;
  score: number;
  kind: RecommendationReasonKind;
  text: string;
}

const REASON_SCORE: Record<RecommendationReasonKind, number> = {
  followed_creator: 40,
  overlap: 30,
  followed_category: 20,
  interest: 15,
  editor_pick: 10,
  popular: 0,
};

/** Overlaps below this are not a reason ("shares 1 company" says nothing). */
const MIN_OVERLAP = 2;
const POOL_SIZE = 60;
const MAX_PER_CREATOR = 3;

function offer(pool: Map<string, Candidate>, candidate: Candidate): void {
  const existing = pool.get(candidate.id);
  if (!existing || existing.score < candidate.score) pool.set(candidate.id, candidate);
}

/**
 * Indices recommended to `viewer`, best first, each with the reason it is shown:
 * - "Because you follow <creator>" — public indices of creators the viewer follows;
 * - "Shares N companies with <index>" — overlap with an index the viewer follows or owns;
 * - "Because you follow indices in <category>" — categories of followed indices;
 * - "Popular in <category>" — the viewer's onboarding interests;
 * - "Editor's pick" / "Popular on Indexator" — the fallback for guests and new users.
 * Never includes the viewer's own indices or indices they already follow; only public, published
 * indices. Ties are broken by this week's trending order.
 */
export async function getRecommendedIndices(
  viewer: Viewer,
  options: { limit?: number } = {},
): Promise<Recommendation[]> {
  await requestTime();
  const limit = Math.min(POOL_SIZE, Math.max(1, Math.floor(options.limit ?? 12)));
  const pool = new Map<string, Candidate>();
  let exclude: string[] = [];

  if (viewer) {
    const [me] = await db
      .select({ interests: users.interests })
      .from(users)
      .where(eq(users.id, viewer.id))
      .limit(1);
    const ownRows = await db
      .select({ id: indices.id, name: indices.name, versionId: indices.currentVersionId })
      .from(indices)
      .where(eq(indices.ownerId, viewer.id));
    const followedRows = await db
      .select({
        id: indices.id,
        name: indices.name,
        category: indices.category,
        versionId: indices.currentVersionId,
      })
      .from(indexFollows)
      .innerJoin(indices, eq(indices.id, indexFollows.indexId))
      .where(and(eq(indexFollows.userId, viewer.id), visibleToViewer(viewer)));
    exclude = [...new Set([...ownRows, ...followedRows].map((row) => row.id))];
    const notExcluded = exclude.length ? notInArray(indices.id, exclude) : undefined;

    // Creators the viewer follows.
    const creatorRows = await db
      .select({ id: indices.id, creator: users.displayName })
      .from(userFollows)
      .innerJoin(indices, eq(indices.ownerId, userFollows.followingId))
      .innerJoin(users, eq(users.id, indices.ownerId))
      .where(and(eq(userFollows.followerId, viewer.id), publiclyVisible(), notExcluded))
      .orderBy(desc(indices.publishedAt), asc(indices.id))
      .limit(POOL_SIZE);
    for (const row of creatorRows) {
      offer(pool, {
        id: row.id,
        score: REASON_SCORE.followed_creator,
        kind: "followed_creator",
        text: `Because you follow ${row.creator}`,
      });
    }

    // Companies in common with indices the viewer follows or owns.
    const references = [...ownRows, ...followedRows].filter(
      (row): row is typeof row & { versionId: string } => row.versionId !== null,
    );
    if (references.length) {
      const nameByVersion = new Map(references.map((row) => [row.versionId, row.name]));
      const mine = alias(indexConstituents, "mine");
      const theirs = alias(indexConstituents, "theirs");
      const overlapRows = await db
        .select({
          id: indices.id,
          referenceVersion: mine.versionId,
          shared: sql<number>`count(*)`.mapWith(Number),
        })
        .from(mine)
        .innerJoin(theirs, eq(theirs.securityId, mine.securityId))
        .innerJoin(indices, eq(indices.currentVersionId, theirs.versionId))
        .where(
          and(
            inArray(
              mine.versionId,
              references.map((row) => row.versionId),
            ),
            publiclyVisible(),
            notExcluded,
          ),
        )
        .groupBy(indices.id, mine.versionId)
        .having(sql`count(*) >= ${MIN_OVERLAP}`)
        .orderBy(desc(sql`count(*)`), asc(indices.id))
        .limit(POOL_SIZE * 2);
      for (const row of overlapRows) {
        const reference = nameByVersion.get(row.referenceVersion);
        if (!reference) continue;
        offer(pool, {
          id: row.id,
          // More companies in common rank higher within the reason.
          score: REASON_SCORE.overlap + Math.min(row.shared, 9),
          kind: "overlap",
          text: `Shares ${row.shared} companies with ${reference}`,
        });
      }
    }

    // Categories: of followed indices first, then onboarding interests.
    const followedCategories = [...new Set(followedRows.map((row) => row.category))];
    const interests = (me?.interests ?? []).filter((slug) => !followedCategories.includes(slug));
    const byCategory = async (categories: string[], kind: "followed_category" | "interest") => {
      if (!categories.length) return;
      const page = await listIndexCards(
        { category: categories, excludeIds: exclude, sort: "trending", limit: POOL_SIZE },
        viewer,
      );
      for (const card of page.items) {
        const category = categoryName(card.category);
        offer(pool, {
          id: card.id,
          score: REASON_SCORE[kind],
          kind,
          text:
            kind === "followed_category"
              ? `Because you follow indices in ${category}`
              : `Popular in ${category}`,
        });
      }
    };
    await byCategory(followedCategories, "followed_category");
    await byCategory(interests, "interest");
  }

  // Fallback and tie-break: editor's picks and this week's trending order.
  const [picks, trending] = await Promise.all([
    listIndexCards(
      { isEditorPick: true, excludeIds: exclude, sort: "trending", limit: POOL_SIZE },
      viewer,
    ),
    listIndexCards({ excludeIds: exclude, sort: "trending", limit: POOL_SIZE }, viewer),
  ]);
  for (const card of picks.items) {
    offer(pool, {
      id: card.id,
      score: REASON_SCORE.editor_pick,
      kind: "editor_pick",
      text: "Editor's pick",
    });
  }
  for (const card of trending.items) {
    offer(pool, {
      id: card.id,
      score: REASON_SCORE.popular,
      kind: "popular",
      text: "Popular on Indexator",
    });
  }
  const trendRank = new Map(trending.items.map((card, rank) => [card.id, rank]));

  const ranked = [...pool.values()].sort(
    (a, b) =>
      b.score - a.score ||
      (trendRank.get(a.id) ?? POOL_SIZE) - (trendRank.get(b.id) ?? POOL_SIZE) ||
      a.id.localeCompare(b.id),
  );
  const cards = new Map(
    (
      await cardsInOrder(
        ranked.slice(0, POOL_SIZE).map((candidate) => candidate.id),
        viewer,
      )
    ).map((card) => [card.id, card]),
  );

  // At most a few per creator, unless nothing else is left.
  const chosen: Recommendation[] = [];
  const deferred: Recommendation[] = [];
  const perCreator = new Map<string, number>();
  for (const candidate of ranked) {
    const card = cards.get(candidate.id);
    if (!card || card.viewer.isOwner || card.viewer.following) continue;
    const recommendation = { index: card, reason: { kind: candidate.kind, text: candidate.text } };
    const seen = perCreator.get(card.creator.id) ?? 0;
    if (seen >= MAX_PER_CREATOR) {
      deferred.push(recommendation);
      continue;
    }
    perCreator.set(card.creator.id, seen + 1);
    chosen.push(recommendation);
    if (chosen.length >= limit) break;
  }
  return [...chosen, ...deferred].slice(0, limit);
}

/* -------------------------------- activity feed -------------------------------- */

/**
 * What the creators `viewer` follows have published lately, newest first: a new index
 * (`published`) or their own version of someone else's (`forked`, with the original when the
 * viewer can see it). Only public, published indices. Empty for guests.
 */
export async function getActivityFeed(
  viewer: Viewer,
  options: { cursor?: string | null; limit?: number } = {},
): Promise<ActivityPage> {
  await requestTime();
  if (!viewer) return { items: [], nextCursor: null };
  const limit = pageSize(options.limit);
  const before = decodeCursor(options.cursor);
  const source = alias(indices, "source");
  const beforeCursor = before
    ? or(
        lt(indices.publishedAt, new Date(before.time)),
        and(eq(indices.publishedAt, new Date(before.time)), lt(indices.id, before.id)),
      )
    : undefined;

  const rows = await db
    .select({
      id: indices.id,
      publishedAt: indices.publishedAt,
      forkedFromId: indices.forkedFromId,
      actor: userSummaryColumns,
      sourceSlug: source.slug,
      sourceName: source.name,
    })
    .from(userFollows)
    .innerJoin(indices, eq(indices.ownerId, userFollows.followingId))
    .innerJoin(users, eq(users.id, indices.ownerId))
    .leftJoin(source, and(eq(source.id, indices.forkedFromId), visibleToViewer(viewer, source)))
    .where(
      and(
        eq(userFollows.followerId, viewer.id),
        publiclyVisible(),
        isNotNull(indices.publishedAt),
        beforeCursor,
      ),
    )
    .orderBy(desc(indices.publishedAt), desc(indices.id))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const cards = new Map(
    (
      await cardsInOrder(
        page.map((row) => row.id),
        viewer,
      )
    ).map((card) => [card.id, card]),
  );
  const items = page.flatMap((row): ActivityItem[] => {
    const card = cards.get(row.id);
    if (!card || !row.publishedAt) return [];
    const kind = row.forkedFromId ? "forked" : "published";
    return [
      {
        id: `${kind}:${row.id}`,
        kind,
        at: row.publishedAt,
        actor: toUserSummary(row.actor),
        index: card,
        source:
          row.sourceSlug !== null && row.sourceName !== null
            ? { slug: row.sourceSlug, name: row.sourceName }
            : null,
      },
    ];
  });
  const last = page[page.length - 1];
  return {
    items,
    nextCursor:
      rows.length > limit && last?.publishedAt
        ? encodeCursor(last.publishedAt.getTime(), last.id)
        : null,
  };
}

/* -------------------------------- index of the day ----------------------------- */

/** Engagement weights of the community pick (the same as the trending score of `@/lib/indices`). */
const ENGAGEMENT_WEIGHTS = { view: 1, like: 2, comment: 3, save: 3, follow: 4 } as const;
const ENGAGEMENT_WINDOW_DAYS = 7;
/** A featured index is not featured again within this many days. */
export const INDEX_OF_THE_DAY_COOLDOWN_DAYS = 14;

interface CommunityPick {
  id: string;
  ownerId: string;
  views: number;
  likes: number;
  comments: number;
  saves: number;
  follows: number;
}

/** The public index with the most engagement in the 7 days up to and including `date`. */
async function selectCommunityPick(tx: DbExecutor, date: ISODate): Promise<CommunityPick | null> {
  const firstDay = addDays(date, -(ENGAGEMENT_WINDOW_DAYS - 1));
  const start = Date.parse(`${firstDay}T00:00:00Z`);
  const end = Date.parse(`${date}T00:00:00Z`) + DAY_MS;
  const inWindow = (table: typeof indexLikes | typeof indexSaves | typeof indexFollows) =>
    sql<number>`(select count(*) from ${table} where ${table.indexId} = ${indices.id}
      and ${table.createdAt} >= ${start} and ${table.createdAt} < ${end})`.mapWith(Number);
  const views = sql<number>`(select coalesce(sum(${indexViews.count}), 0) from ${indexViews}
    where ${indexViews.indexId} = ${indices.id}
      and ${indexViews.day} >= ${firstDay} and ${indexViews.day} <= ${date})`.mapWith(Number);
  const commentCount = sql<number>`(select count(*) from ${comments}
    where ${comments.indexId} = ${indices.id} and ${comments.deletedAt} is null
      and ${comments.createdAt} >= ${start} and ${comments.createdAt} < ${end})`.mapWith(Number);
  const likes = inWindow(indexLikes);
  const saves = inWindow(indexSaves);
  const follows = inWindow(indexFollows);
  const score = sql`(${views} * ${ENGAGEMENT_WEIGHTS.view} + ${likes} * ${ENGAGEMENT_WEIGHTS.like}
    + ${commentCount} * ${ENGAGEMENT_WEIGHTS.comment} + ${saves} * ${ENGAGEMENT_WEIGHTS.save}
    + ${follows} * ${ENGAGEMENT_WEIGHTS.follow})`;
  const recentlyFeatured = sql`exists (select 1 from ${indexOfTheDay}
    where ${indexOfTheDay.indexId} = ${indices.id}
      and ${indexOfTheDay.date} >= ${addDays(date, -INDEX_OF_THE_DAY_COOLDOWN_DAYS)}
      and ${indexOfTheDay.date} < ${date})`;

  const [row] = await tx
    .select({
      id: indices.id,
      ownerId: indices.ownerId,
      views,
      likes,
      comments: commentCount,
      saves,
      follows,
    })
    .from(indices)
    .where(
      and(publiclyVisible(), lt(indices.publishedAt, new Date(end)), sql`not ${recentlyFeatured}`),
    )
    .orderBy(desc(score), asc(indices.publishedAt), asc(indices.id))
    .limit(1);
  return row ?? null;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function communityBlurb(pick: CommunityPick, date: ISODate): string {
  const parts = [
    pick.follows ? plural(pick.follows, "new follower") : null,
    pick.likes ? plural(pick.likes, "like") : null,
    pick.comments ? plural(pick.comments, "comment") : null,
    pick.saves ? plural(pick.saves, "save") : null,
    pick.views ? plural(pick.views, "view") : null,
  ].filter((part): part is string => part !== null);
  if (parts.length === 0) {
    return `Picked from the public indices not featured in the ${INDEX_OF_THE_DAY_COOLDOWN_DAYS} days before ${date}.`;
  }
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `Most community activity in the ${ENGAGEMENT_WINDOW_DAYS} days to ${date}: ${list}.`;
}

async function featureNotification(
  tx: DbExecutor,
  ownerId: string,
  indexId: string,
  date: ISODate,
  source: IndexOfTheDaySource,
): Promise<void> {
  await notify(tx, ownerId, {
    type: "index_featured",
    actorId: null,
    indexId,
    data: { date, source },
    dedupeKey: dedupeKeys.indexOfTheDay(date),
  });
}

async function toIndexOfTheDay(
  row: typeof indexOfTheDay.$inferSelect,
  viewer: Viewer,
): Promise<IndexOfTheDay | null> {
  // Shown to everyone, so only while the index is public.
  const [card] = await cardsInOrder([row.indexId], viewer);
  if (!card || card.visibility !== "public" || card.status !== "published") return null;
  return { date: row.date, source: row.source, blurb: row.blurb, index: card };
}

/**
 * The Index of the Day for `date` (pass the request's date; this function never reads the
 * clock). The first call for a date decides and stores it — the editorial pick when one was set
 * with `setEditorialIndexOfTheDay`, otherwise the community pick: the public, published index with
 * the most engagement in the 7 days up to `date` that was not featured in the 14 days before
 * (ties: earlier publication, then id). That call also notifies the owner once. Later and
 * concurrent calls return the stored choice. `null` when there is no public index, or the featured
 * index has since been made private or deleted.
 */
export async function getIndexOfTheDay(
  date: ISODate,
  viewer: Viewer = null,
): Promise<IndexOfTheDay | null> {
  if (!isISODate(date)) return null;
  await requestTime();
  const [stored] = await db
    .select()
    .from(indexOfTheDay)
    .where(eq(indexOfTheDay.date, date))
    .limit(1);
  if (stored) return toIndexOfTheDay(stored, viewer);

  const row = await writeTransaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(indexOfTheDay)
      .where(eq(indexOfTheDay.date, date))
      .limit(1);
    if (existing) return existing;
    const pick = await selectCommunityPick(tx, date);
    if (!pick) return null;
    const [inserted] = await tx
      .insert(indexOfTheDay)
      .values({ date, indexId: pick.id, source: "community", blurb: communityBlurb(pick, date) })
      .onConflictDoNothing()
      .returning();
    if (!inserted) {
      const [winner] = await tx.select().from(indexOfTheDay).where(eq(indexOfTheDay.date, date));
      return winner ?? null;
    }
    await featureNotification(tx, pick.ownerId, pick.id, date, "community");
    return inserted;
  });
  return row ? toIndexOfTheDay(row, viewer) : null;
}

/**
 * Sets the editorial Index of the Day for `date` (seeds, admin tools; there is no user action).
 * The index must be public and published. Replaces a community pick of that date, and notifies
 * the owner once per date. Returns `false` when the index is not eligible.
 */
export async function setEditorialIndexOfTheDay(input: {
  date: ISODate;
  indexId: string;
  blurb?: string | null;
}): Promise<boolean> {
  if (!isISODate(input.date)) return false;
  return writeTransaction(async (tx) => {
    const [index] = await tx
      .select({ id: indices.id, ownerId: indices.ownerId })
      .from(indices)
      .where(and(eq(indices.id, input.indexId), publiclyVisible()))
      .limit(1);
    if (!index) return false;
    await tx
      .insert(indexOfTheDay)
      .values({
        date: input.date,
        indexId: index.id,
        source: "editorial",
        blurb: input.blurb ?? null,
      })
      .onConflictDoUpdate({
        target: indexOfTheDay.date,
        set: { indexId: index.id, source: "editorial", blurb: input.blurb ?? null },
      });
    await featureNotification(tx, index.ownerId, index.id, input.date, "editorial");
    return true;
  });
}

/** Past Indices of the Day up to `date`, newest first (for an archive strip). */
export async function listRecentIndicesOfTheDay(
  date: ISODate,
  viewer: Viewer = null,
  limit = 7,
): Promise<IndexOfTheDay[]> {
  if (!isISODate(date)) return [];
  await requestTime();
  const rows = await db
    .select()
    .from(indexOfTheDay)
    .where(and(gte(indexOfTheDay.date, addDays(date, -365)), sql`${indexOfTheDay.date} <= ${date}`))
    .orderBy(desc(indexOfTheDay.date))
    .limit(Math.min(30, Math.max(1, limit)));
  const cards = new Map(
    (
      await cardsInOrder(
        rows.map((row) => row.indexId),
        viewer,
      )
    ).map((card): [string, IndexCardData] => [card.id, card]),
  );
  return rows.flatMap((row) => {
    const card = cards.get(row.indexId);
    return card && card.visibility === "public" && card.status === "published"
      ? [{ date: row.date, source: row.source, blurb: row.blurb, index: card }]
      : [];
  });
}
