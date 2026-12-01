/**
 * Index mutations. Every function takes the acting user's id and authorises inside: only the
 * owner can change an index, and an index that is not the caller's is reported as "not found".
 *
 * Input is validated here (zod + reference data), whatever the caller already checked.
 * Composition and methodology of a published index are never edited in place: a change creates a
 * new version that applies from the next trading day, so values already published stay as they are.
 */

import "server-only";

import { and, eq, ne } from "drizzle-orm";
import type { z } from "zod";

import {
  benchmarks,
  db,
  indexConstituents,
  indexVersions,
  indices,
  type Index,
  type NewIndex,
  type NewIndexConstituent,
  type Transaction,
} from "@/lib/db";
import { DEFAULT_CATEGORY_SLUG } from "@/lib/domain/categories";
import { BASE_INDEX_VALUE } from "@/lib/domain/methodology";
import { LIMITS } from "@/lib/domain/validators";
import { equalWeights, normalizeWeights, type ISODate, type WeightMap } from "@/lib/engine";
import { getMarketData, getSecuritiesByIds, type SecurityListItem } from "@/lib/market";
import { onIndexForked, onIndexPublished } from "@/lib/social/hooks";
import { nextBusinessDay } from "@/lib/utils/dates";
import { newId } from "@/lib/utils/ids";
import { checkSlug, suggestSlug, withSlugSuffix } from "@/lib/utils/slug";

import { findOwnedIndex, findVisibleIndexBySlug } from "./access";
import {
  computeIndex,
  ensureIndexFresh,
  latestAllowedStartDate,
  loadIndexVersions,
  marketCapTargets,
  unselectableProblem,
  type VersionWithConstituents,
} from "./compute";
import {
  EARLIEST_START_DATE,
  fieldErrorsFrom,
  indexDraftSchema,
  indexIdSchema,
  indexUpdateSchema,
  MAX_INDEX_CONSTITUENTS,
  MIN_PUBLISH_CONSTITUENTS,
  publishIndexSchema,
  setVisibilitySchema,
  slugAvailabilitySchema,
  weightsProblem,
  type ConstituentInput,
  type IndexDraft,
  type IndexUpdate,
} from "./schemas";
import { requestTime } from "./request-time";
import type { FieldErrors, MutationResult, SlugAvailability, UpdatePublishedResult } from "./types";
import {
  isForeignKeyViolation,
  isUniqueViolation,
  writeBatch,
  writeTransaction,
} from "./write-lock";

type Failure = Extract<MutationResult, { ok: false }>;

const NOT_FOUND: Failure = { ok: false, code: "not_found", error: "This index does not exist." };

/** Weights closer than this are the same weight (they are stored as doubles). */
const WEIGHT_EPSILON = 1e-9;
const SLUG_ATTEMPTS = 4;

function invalid(error: string, fieldErrors?: FieldErrors): Failure {
  return { ok: false, code: "invalid", error, ...(fieldErrors ? { fieldErrors } : {}) };
}

function invalidField(field: string, message: string): Failure {
  return invalid(message, { [field]: [message] });
}

function invalidInput(error: z.ZodError): Failure {
  return invalid("Please check the highlighted fields.", fieldErrorsFrom(error));
}

function conflict(error: string): Failure {
  return { ok: false, code: "conflict", error };
}

/* ---------------------------------- validation --------------------------------- */

function startDateProblem(startDate: ISODate, now: Date): Failure | null {
  if (startDate < EARLIEST_START_DATE) {
    return invalidField("startDate", `The start date cannot be before ${EARLIEST_START_DATE}.`);
  }
  if (startDate > latestAllowedStartDate(now)) {
    return invalidField("startDate", "The start date cannot be in the future.");
  }
  return null;
}

async function benchmarkProblem(benchmarkId: string | null | undefined): Promise<Failure | null> {
  if (!benchmarkId) return null;
  const [row] = await db
    .select({ id: benchmarks.id })
    .from(benchmarks)
    .where(eq(benchmarks.id, benchmarkId))
    .limit(1);
  return row ? null : invalidField("benchmarkId", "This benchmark is not available.");
}

type ConstituentRow = Omit<NewIndexConstituent, "versionId">;

interface Composition {
  rows: ConstituentRow[];
  items: SecurityListItem[];
}

/**
 * Checks the companies of a composition against the reference data and derives the stored target
 * weights: the entered ones for custom weighting (rescaled to total exactly 1), 1/n for equal
 * weighting, the current market-cap weights for market-cap weighting.
 *
 * `retained` are security ids the index already holds: they stay allowed even when the security
 * has been delisted since, because removing a member is the creator's decision.
 */
async function resolveComposition(
  constituents: readonly ConstituentInput[],
  method: IndexDraft["weightingMethod"],
  currency: string,
  retained: ReadonlySet<string> = new Set(),
): Promise<Composition | Failure> {
  const ids = constituents.map((item) => item.securityId);
  const items = await getSecuritiesByIds(ids);
  const problem = unselectableProblem(ids, items, retained);
  if (problem) return invalidField("constituents", problem);

  let targets: WeightMap;
  if (method === "custom") {
    targets = normalizeWeights(
      Object.fromEntries(constituents.map((item) => [item.securityId, item.targetWeight ?? 0])),
    );
  } else if (method === "market_cap") {
    targets = await marketCapTargets(items, currency);
  } else {
    targets = equalWeights(ids);
  }

  const rows = constituents.map((item, position): ConstituentRow => ({
    securityId: item.securityId,
    targetWeight: targets[item.securityId] ?? 0,
    position,
    rationale: item.rationale ? item.rationale : null,
    evidence: item.evidence ?? null,
  }));
  return { rows, items };
}

function isFailure(value: object): value is Failure {
  return "ok" in value && value.ok === false;
}

/* ------------------------------------- slugs ----------------------------------- */

async function isSlugTaken(slug: string, exceptIndexId?: string): Promise<boolean> {
  const [row] = await db
    .select({ id: indices.id })
    .from(indices)
    .where(
      exceptIndexId
        ? and(eq(indices.slug, slug), ne(indices.id, exceptIndexId))
        : eq(indices.slug, slug),
    )
    .limit(1);
  return row !== undefined;
}

function randomSlugSuffix(): string {
  return newId(6).toLowerCase();
}

/** A valid slug derived from `name` that no index uses right now. */
async function availableSlug(name: string): Promise<string> {
  const base = suggestSlug(name, randomSlugSuffix());
  if (!(await isSlugTaken(base))) return base;
  for (let n = 2; n <= SLUG_ATTEMPTS; n += 1) {
    const candidate = withSlugSuffix(base, n);
    if (checkSlug(candidate).ok && !(await isSlugTaken(candidate))) return candidate;
  }
  return withSlugSuffix(base, randomSlugSuffix());
}

/**
 * Whether `/i/<slug>` can be claimed: valid format, not reserved, not used by another index.
 * Pass `indexId` when checking for an existing index, so its own address counts as available;
 * it only counts for an index `userId` owns (anyone else would learn which id has which address).
 */
export async function checkSlugAvailability(
  input: unknown,
  userId: string | null = null,
): Promise<SlugAvailability> {
  const parsed = slugAvailabilitySchema.safeParse(input);
  if (!parsed.success) return { slug: "", available: false, reason: "Enter an address." };
  const { slug } = parsed.data;
  const check = checkSlug(slug);
  if (!check.ok) return { slug, available: false, reason: check.error };
  await requestTime();
  const ownIndexId =
    parsed.data.indexId && userId && (await findOwnedIndex(parsed.data.indexId, userId))
      ? parsed.data.indexId
      : undefined;
  if (await isSlugTaken(slug, ownIndexId)) {
    return { slug, available: false, reason: "This address is already taken." };
  }
  return { slug, available: true };
}

/** A free, valid address suggested from an index name (for the publish step's default). */
export async function suggestIndexSlug(name: string): Promise<string> {
  await requestTime();
  return availableSlug(name);
}

/* ---------------------------------- save draft --------------------------------- */

function metadataOf(draft: IndexDraft | IndexUpdate) {
  return {
    name: draft.name,
    tagline: draft.tagline,
    thesis: draft.thesis,
    // The column cannot be empty; `categoryChosen` says whether the value is the creator's.
    category: draft.category ?? DEFAULT_CATEGORY_SLUG,
    categoryChosen: draft.category !== null,
    tags: draft.tags,
    icon: draft.icon,
    color: draft.color,
    benchmarkId: draft.benchmarkId ?? null,
    defaultReturnType: draft.defaultReturnType,
    eligibility: draft.eligibility ?? null,
  } satisfies Partial<NewIndex>;
}

interface NewIndexPlan {
  index: Omit<NewIndex, "id" | "slug" | "currentVersionId">;
  version: { effectiveFrom: ISODate } & Pick<IndexDraft, "weightingMethod" | "rebalanceFrequency">;
  rows: ConstituentRow[];
  /** Runs inside the inserting transaction (notifications of the same event). */
  afterInsert?: (tx: Transaction, id: string) => Promise<void>;
}

/** Inserts an index with its first version, retrying with another address when the slug is taken. */
async function insertIndex(plan: NewIndexPlan): Promise<{ id: string; slug: string }> {
  const id = newId();
  const versionId = newId();
  for (let attempt = 0; ; attempt += 1) {
    const slug =
      attempt === 0
        ? await availableSlug(plan.index.name)
        : withSlugSuffix(suggestSlug(plan.index.name, randomSlugSuffix()), randomSlugSuffix());
    try {
      await writeTransaction(async (tx) => {
        await tx.insert(indices).values({ ...plan.index, id, slug });
        await tx
          .insert(indexVersions)
          .values({ id: versionId, indexId: id, version: 1, ...plan.version });
        if (plan.rows.length > 0) {
          await tx
            .insert(indexConstituents)
            .values(plan.rows.map((row) => ({ ...row, versionId })));
        }
        await tx.update(indices).set({ currentVersionId: versionId }).where(eq(indices.id, id));
        await plan.afterInsert?.(tx, id);
      });
      return { id, slug };
    } catch (error) {
      if (attempt >= SLUG_ATTEMPTS || !isUniqueViolation(error)) throw error;
    }
  }
}

/**
 * Creates a draft (no `id`) or updates one the user owns. A draft may be incomplete — fewer than
 * two companies — but whatever it holds is valid: distinct, selectable companies, at most 50,
 * custom weights totalling 100%, a start date within the available history. Equal and market-cap
 * target weights are recomputed on every save.
 */
export async function saveDraft(
  userId: string,
  input: unknown,
): Promise<MutationResult<{ id: string; slug: string }>> {
  const parsed = indexDraftSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const draft = parsed.data;

  const existing = draft.id ? await findOwnedIndex(draft.id, userId) : null;
  if (draft.id && !existing) return NOT_FOUND;
  if (existing && existing.status !== "draft") {
    return conflict("This index is already published. Edit the published index instead.");
  }

  const failure =
    startDateProblem(draft.startDate, new Date()) ?? (await benchmarkProblem(draft.benchmarkId));
  if (failure) return failure;
  const composition = await resolveComposition(
    draft.constituents,
    draft.weightingMethod,
    draft.currency,
  );
  if (isFailure(composition)) return composition;
  const { rows } = composition;
  const versionFields = {
    effectiveFrom: draft.startDate,
    weightingMethod: draft.weightingMethod,
    rebalanceFrequency: draft.rebalanceFrequency,
  };

  if (!existing) {
    const created = await insertIndex({
      index: {
        ...metadataOf(draft),
        ownerId: userId,
        status: "draft",
        visibility: "private",
        baseValue: BASE_INDEX_VALUE,
        startDate: draft.startDate,
        currency: draft.currency,
      },
      version: versionFields,
      rows,
    });
    return { ok: true, ...created };
  }

  const indexId = existing.id;
  const outcome = await writeTransaction(async (tx) => {
    const [current] = await tx
      .select({ status: indices.status, currentVersionId: indices.currentVersionId })
      .from(indices)
      .where(and(eq(indices.id, indexId), eq(indices.ownerId, userId)))
      .limit(1);
    if (!current) return "missing";
    // Published between the check above and this transaction: its version is now history.
    if (current.status !== "draft") return "published";

    let versionId = current.currentVersionId;
    if (versionId) {
      await tx.update(indexVersions).set(versionFields).where(eq(indexVersions.id, versionId));
      await tx.delete(indexConstituents).where(eq(indexConstituents.versionId, versionId));
    } else {
      versionId = newId();
      await tx
        .insert(indexVersions)
        .values({ id: versionId, indexId, version: 1, ...versionFields });
    }
    if (rows.length > 0) {
      const target = versionId;
      await tx.insert(indexConstituents).values(rows.map((row) => ({ ...row, versionId: target })));
    }
    await tx
      .update(indices)
      .set({
        ...metadataOf(draft),
        startDate: draft.startDate,
        currency: draft.currency,
        currentVersionId: versionId,
      })
      .where(eq(indices.id, indexId));
    return "saved";
  });
  if (outcome === "missing") return NOT_FOUND;
  if (outcome === "published") {
    return conflict("This index is already published. Edit the published index instead.");
  }
  return { ok: true, id: indexId, slug: existing.slug };
}

/* ------------------------------------ publish ---------------------------------- */

function currentVersionOf(
  index: Pick<Index, "currentVersionId">,
  versions: readonly VersionWithConstituents[],
): VersionWithConstituents | undefined {
  return (
    versions.find((version) => version.id === index.currentVersionId) ??
    versions[versions.length - 1]
  );
}

async function computeAfterWrite(indexId: string, force: boolean): Promise<void> {
  try {
    await (force ? computeIndex(indexId) : ensureIndexFresh(indexId));
  } catch (error) {
    // The change itself is saved; the cache is rebuilt on the next read instead.
    console.error(`[indices] Could not compute index ${indexId} after a change:`, error);
  }
}

/**
 * Publishes a draft: validates it completely (2–50 selectable companies, weights totalling 100%,
 * a claimable address), sets the live inception to now and computes its values. `visibility`
 * decides whether the published index is public or stays visible to its owner only.
 */
export async function publishIndex(
  userId: string,
  input: unknown,
): Promise<MutationResult<{ id: string; slug: string; visibility: Index["visibility"] }>> {
  const parsed = publishIndexSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { id, visibility } = parsed.data;

  const existing = await findOwnedIndex(id, userId);
  if (!existing) return NOT_FOUND;
  if (existing.status !== "draft") return conflict("This index is already published.");

  if (existing.name.trim().length < LIMITS.indexNameMin) {
    return invalidField("name", "Give your index a name before publishing.");
  }
  if (!existing.categoryChosen) {
    return invalidField("category", "Choose a category before publishing.");
  }
  const now = new Date();
  const dateFailure = startDateProblem(existing.startDate, now);
  if (dateFailure) return dateFailure;

  const version = currentVersionOf(existing, await loadIndexVersions(id));
  const members = version?.constituents ?? [];
  if (!version || members.length < MIN_PUBLISH_CONSTITUENTS) {
    return invalidField(
      "constituents",
      `Add at least ${MIN_PUBLISH_CONSTITUENTS} companies before publishing.`,
    );
  }
  if (members.length > MAX_INDEX_CONSTITUENTS) {
    return invalidField(
      "constituents",
      `An index can hold at most ${MAX_INDEX_CONSTITUENTS} companies.`,
    );
  }
  const ids = members.map((member) => member.securityId);
  const items = await getSecuritiesByIds(ids);
  const unselectable = unselectableProblem(ids, items);
  if (unselectable) return invalidField("constituents", unselectable);

  let targets: WeightMap | null = null;
  if (version.weightingMethod === "custom") {
    const problem = weightsProblem("custom", members);
    if (problem) return invalidField("weights", problem);
  } else if (version.weightingMethod === "market_cap") {
    targets = await marketCapTargets(items, existing.currency);
  } else {
    targets = equalWeights(ids);
  }

  const slug = parsed.data.slug ?? existing.slug;
  const slugCheck = checkSlug(slug);
  if (!slugCheck.ok) return invalidField("slug", slugCheck.error);
  if (await isSlugTaken(slug, id)) return invalidField("slug", "This address is already taken.");

  let outcome: "published" | "missing" | "already";
  try {
    outcome = await writeTransaction(async (tx) => {
      const [current] = await tx
        .select({ status: indices.status })
        .from(indices)
        .where(and(eq(indices.id, id), eq(indices.ownerId, userId)))
        .limit(1);
      if (!current) return "missing";
      if (current.status !== "draft") return "already";
      if (targets) {
        for (const member of members) {
          await tx
            .update(indexConstituents)
            .set({ targetWeight: targets[member.securityId] ?? 0 })
            .where(
              and(
                eq(indexConstituents.versionId, version.id),
                eq(indexConstituents.securityId, member.securityId),
              ),
            );
        }
      }
      await tx
        .update(indices)
        .set({ status: "published", visibility, slug, publishedAt: now })
        .where(eq(indices.id, id));
      await onIndexPublished(tx, { indexId: id, ownerId: userId, visibility });
      return "published";
    });
  } catch (error) {
    if (isUniqueViolation(error)) return invalidField("slug", "This address is already taken.");
    throw error;
  }
  if (outcome === "missing") return NOT_FOUND;
  if (outcome === "already") return conflict("This index is already published.");

  await computeAfterWrite(id, true);
  return { ok: true, id, slug, visibility };
}

/* ------------------------------- update published ------------------------------ */

function compositionChanged(
  current: VersionWithConstituents,
  update: IndexUpdate,
  rows: readonly ConstituentRow[],
): boolean {
  if (
    current.weightingMethod !== update.weightingMethod ||
    current.rebalanceFrequency !== update.rebalanceFrequency ||
    current.constituents.length !== rows.length
  ) {
    return true;
  }
  const stored = new Map(current.constituents.map((member) => [member.securityId, member]));
  return rows.some((row) => {
    const before = stored.get(row.securityId);
    if (!before) return true;
    // Only entered weights are part of the methodology; the other methods derive their own.
    return (
      update.weightingMethod === "custom" &&
      Math.abs(before.targetWeight - row.targetWeight) > WEIGHT_EPSILON
    );
  });
}

/**
 * Edits a published index the user owns.
 *
 * - Metadata (name, texts, category, tags, icon, colour, benchmark, default return type,
 *   eligibility, each company's rationale / evidence, display order) is changed in place.
 * - A change of companies, entered weights, weighting method or rebalance frequency becomes a new
 *   version effective the next trading day. Values up to today are computed with the versions that
 *   were in force then, so the published track record does not change. A version that has not
 *   taken effect yet is amended instead of stacking another one on the same date.
 * - Start date and currency are fixed at publication.
 */
export async function updatePublishedIndex(
  userId: string,
  input: unknown,
): Promise<MutationResult<UpdatePublishedResult>> {
  const parsed = indexUpdateSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const update = parsed.data;
  const indexId = update.id;

  const existing = await findOwnedIndex(indexId, userId);
  if (!existing) return NOT_FOUND;
  if (existing.status !== "published") {
    return conflict("This index is still a draft. Save it as a draft instead.");
  }
  if (update.startDate && update.startDate !== existing.startDate) {
    return invalidField("startDate", "The start date of a published index cannot be changed.");
  }
  if (update.currency && update.currency !== existing.currency) {
    return invalidField("currency", "The currency of a published index cannot be changed.");
  }
  const benchmarkFailure = await benchmarkProblem(update.benchmarkId);
  if (benchmarkFailure) return benchmarkFailure;

  const versions = await loadIndexVersions(indexId);
  const current = currentVersionOf(existing, versions);
  if (!current) return conflict("This index has no composition to edit.");
  const composition = await resolveComposition(
    update.constituents,
    update.weightingMethod,
    existing.currency,
    new Set(current.constituents.map((member) => member.securityId)),
  );
  if (isFailure(composition)) return composition;
  const { rows } = composition;

  const changed = compositionChanged(current, update, rows);
  const latest = await getMarketData().latestTradingDate(new Date());
  // No value dated on or after its start exists yet, so amending it rewrites nothing.
  const pending = current.effectiveFrom > latest;
  const nextVersion = Math.max(...versions.map((version) => version.version)) + 1;
  const target =
    changed && !pending
      ? { id: newId(), version: nextVersion, effectiveFrom: nextBusinessDay(latest) }
      : { id: current.id, version: current.version, effectiveFrom: current.effectiveFrom };
  const note = update.note ? update.note : null;

  let outcome: "saved" | "missing" | "stale";
  try {
    outcome = await writeTransaction(async (tx) => {
      const [row] = await tx
        .select({ status: indices.status, currentVersionId: indices.currentVersionId })
        .from(indices)
        .where(and(eq(indices.id, indexId), eq(indices.ownerId, userId)))
        .limit(1);
      if (!row || row.status !== "published") return "missing";
      // Edited elsewhere since it was loaded: the comparison above was made against old data.
      if (row.currentVersionId !== current.id) return "stale";

      await tx.update(indices).set(metadataOf(update)).where(eq(indices.id, indexId));

      if (!changed) {
        for (const item of rows) {
          await tx
            .update(indexConstituents)
            .set({ position: item.position, rationale: item.rationale, evidence: item.evidence })
            .where(
              and(
                eq(indexConstituents.versionId, current.id),
                eq(indexConstituents.securityId, item.securityId),
              ),
            );
        }
        return "saved";
      }

      const versionFields = {
        weightingMethod: update.weightingMethod,
        rebalanceFrequency: update.rebalanceFrequency,
        note,
      };
      if (pending) {
        await tx.update(indexVersions).set(versionFields).where(eq(indexVersions.id, current.id));
        await tx.delete(indexConstituents).where(eq(indexConstituents.versionId, current.id));
      } else {
        await tx.insert(indexVersions).values({
          id: target.id,
          indexId,
          version: target.version,
          effectiveFrom: target.effectiveFrom,
          ...versionFields,
        });
        await tx
          .update(indices)
          .set({ currentVersionId: target.id })
          .where(eq(indices.id, indexId));
      }
      await tx
        .insert(indexConstituents)
        .values(rows.map((item) => ({ ...item, versionId: target.id })));
      return "saved";
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    outcome = "stale";
  }
  if (outcome === "missing") return NOT_FOUND;
  if (outcome === "stale") {
    return conflict("This index was changed in another window. Reload it and try again.");
  }

  await computeAfterWrite(indexId, false);
  return {
    ok: true,
    id: indexId,
    slug: existing.slug,
    compositionChanged: changed,
    version: target.version,
    effectiveFrom: target.effectiveFrom,
  };
}

/* ----------------------------- visibility and delete --------------------------- */

/** Makes a published index public or private. Followers of an index that goes private lose sight of it. */
export async function setVisibility(
  userId: string,
  input: unknown,
): Promise<MutationResult<{ id: string; slug: string; visibility: Index["visibility"] }>> {
  const parsed = setVisibilitySchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const { id, visibility } = parsed.data;
  const existing = await findOwnedIndex(id, userId);
  if (!existing) return NOT_FOUND;
  if (existing.status !== "published") {
    return conflict("A draft is only visible to you. Publish it to choose who can see it.");
  }
  await writeTransaction(async (tx) => {
    await tx
      .update(indices)
      .set({ visibility })
      .where(and(eq(indices.id, id), eq(indices.ownerId, userId)));
    // Going public is when the creator's followers first get to see it (notified once per index).
    await onIndexPublished(tx, { indexId: id, ownerId: userId, visibility });
  });
  return { ok: true, id, slug: existing.slug, visibility };
}

/**
 * Deletes an index the user owns together with its versions, values, follows, likes, saves and
 * comments. Indices duplicated from it stay and lose their attribution link.
 */
export async function deleteIndex(
  userId: string,
  input: unknown,
): Promise<MutationResult<{ id: string; slug: string }>> {
  const parsed = indexIdSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const existing = await findOwnedIndex(parsed.data.id, userId);
  if (!existing) return NOT_FOUND;
  await writeBatch([
    db.delete(indices).where(and(eq(indices.id, existing.id), eq(indices.ownerId, userId))),
  ]);
  return { ok: true, id: existing.id, slug: existing.slug };
}

/* ----------------------------------- duplicate --------------------------------- */

const COPY_SUFFIX = " (copy)";

function copyName(name: string): string {
  return `${name.slice(0, LIMITS.indexNameMax - COPY_SUFFIX.length).trimEnd()}${COPY_SUFFIX}`;
}

/**
 * Starts the user's own version of an index: a new private draft with the source's texts,
 * methodology and companies, attributed to the source through `forkedFromId`. Any index the user
 * can see can be duplicated — so a private index only by its owner. Companies that can no longer
 * be selected are left out and the remaining weights rescaled.
 */
export async function duplicateIndex(
  sourceSlug: string,
  userId: string,
): Promise<MutationResult<{ id: string; slug: string; sourceId: string }>> {
  const source = await findVisibleIndexBySlug(sourceSlug, { id: userId });
  if (!source) return NOT_FOUND;
  const version = currentVersionOf(source, await loadIndexVersions(source.id));
  const members = version?.constituents ?? [];
  const items = await getSecuritiesByIds(members.map((member) => member.securityId));
  const selectable = new Set(
    items.filter((item) => item.type === "common" && item.isActive).map((item) => item.id),
  );
  const kept = members.filter((member) => selectable.has(member.securityId));
  const weights = normalizeWeights(
    Object.fromEntries(kept.map((member) => [member.securityId, member.targetWeight])),
  );
  const rows = kept.map((member, position): ConstituentRow => ({
    securityId: member.securityId,
    targetWeight: weights[member.securityId] ?? 0,
    position,
    rationale: member.rationale,
    evidence: member.evidence,
  }));

  try {
    const created = await insertIndex({
      index: {
        ownerId: userId,
        forkedFromId: source.id,
        status: "draft",
        visibility: "private",
        name: copyName(source.name),
        tagline: source.tagline,
        thesis: source.thesis,
        category: source.category,
        categoryChosen: source.categoryChosen,
        tags: source.tags,
        icon: source.icon,
        color: source.color,
        baseValue: source.baseValue,
        startDate: source.startDate,
        currency: source.currency,
        benchmarkId: source.benchmarkId,
        defaultReturnType: source.defaultReturnType,
        eligibility: source.eligibility,
      },
      version: {
        effectiveFrom: source.startDate,
        weightingMethod: version?.weightingMethod ?? "equal",
        rebalanceFrequency: version?.rebalanceFrequency ?? "quarterly",
      },
      rows,
      afterInsert: (tx, forkId) =>
        onIndexForked(tx, { sourceId: source.id, forkId, actorId: userId }),
    });
    return { ok: true, ...created, sourceId: source.id };
  } catch (error) {
    // The source was deleted while it was being copied.
    if (isForeignKeyViolation(error)) return NOT_FOUND;
    throw error;
  }
}
