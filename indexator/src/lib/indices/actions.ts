"use server";

/**
 * Server actions of the index builder and of index management. Each one authenticates the
 * caller, applies a rate limit, hands the untrusted input to the service in `./mutations` (which
 * validates and authorises it) and expires what the change made stale.
 *
 * They are called from client code with a plain object and return a `MutationResult`:
 * `{ ok: true, … }` or `{ ok: false, code, error, fieldErrors? }`.
 */

import { updateTag } from "next/cache";

import { getViewer, rateLimit, rateLimitMessage } from "@/lib/auth";
import { getClientIp } from "@/lib/auth/cookies";

import { indexCacheTag, INDICES_CACHE_TAG, userIndicesCacheTag } from "./cache-tags";
import { previewIndex } from "./compute";
import {
  checkSlugAvailability,
  deleteIndex,
  duplicateIndex,
  publishIndex,
  saveDraft,
  setVisibility,
  updatePublishedIndex,
} from "./mutations";
import type {
  IndexDraftInput,
  IndexPreviewInput,
  IndexUpdateInput,
  PublishIndexInput,
  SetVisibilityInput,
} from "./schemas";
import type {
  IndexPreview,
  MutationResult,
  SlugAvailability,
  UpdatePublishedResult,
} from "./types";

type Failure = Extract<MutationResult, { ok: false }>;

const MINUTE = 60;
const HOUR = 60 * MINUTE;

const SIGNED_OUT: Failure = {
  ok: false,
  code: "unauthenticated",
  error: "Please sign in to continue.",
};

/** The signed-in user's id, or the failure to return when the caller is signed out or too fast. */
async function actor(
  action: string,
  limit: number,
  windowSeconds: number,
): Promise<{ userId: string } | Failure> {
  const viewer = await getViewer();
  if (!viewer) return SIGNED_OUT;
  const check = await rateLimit(`index:${action}:${viewer.id}`, { limit, windowSeconds });
  if (!check.ok) return { ok: false, code: "rate_limited", error: rateLimitMessage(check) };
  return { userId: viewer.id };
}

/*
 * Expiry is by tag only, never `revalidatePath`. Every page reads its data at request time, so no
 * path holds stale data; and a path revalidation throws away prerendered route shells, which the
 * framework then rebuilds from whichever visitor's request comes next (see `src/proxy.ts`).
 * `updateTag` also tells the caller's browser to drop its cached pages.
 */

/** A change only its owner can see: their library and their own shelves. */
function expireOwnerViews(userId: string): void {
  updateTag(userIndicesCacheTag(userId));
}

/** A change that can alter what anyone sees: lists, rankings, the index page, profiles. */
function expirePublicViews(userId: string, indexId: string): void {
  updateTag(INDICES_CACHE_TAG);
  updateTag(indexCacheTag(indexId));
  updateTag(userIndicesCacheTag(userId));
}

/** Creates a draft (no `id`) or updates one of the caller's drafts. */
export async function saveDraftAction(
  input: IndexDraftInput,
): Promise<MutationResult<{ id: string; slug: string }>> {
  const who = await actor("save", 240, 10 * MINUTE);
  if ("ok" in who) return who;
  const result = await saveDraft(who.userId, input);
  if (result.ok) expireOwnerViews(who.userId);
  return result;
}

/** Publishes one of the caller's drafts as a public or private index. */
export async function publishIndexAction(
  input: PublishIndexInput,
): Promise<MutationResult<{ id: string; slug: string; visibility: "public" | "private" }>> {
  const who = await actor("publish", 30, HOUR);
  if ("ok" in who) return who;
  const result = await publishIndex(who.userId, input);
  if (result.ok) expirePublicViews(who.userId, result.id);
  return result;
}

/** Edits one of the caller's published indices; composition changes become a new version. */
export async function updatePublishedIndexAction(
  input: IndexUpdateInput,
): Promise<MutationResult<UpdatePublishedResult>> {
  const who = await actor("update", 120, HOUR);
  if ("ok" in who) return who;
  const result = await updatePublishedIndex(who.userId, input);
  if (result.ok) expirePublicViews(who.userId, result.id);
  return result;
}

/** Makes one of the caller's published indices public or private. */
export async function setVisibilityAction(
  input: SetVisibilityInput,
): Promise<MutationResult<{ id: string; slug: string; visibility: "public" | "private" }>> {
  const who = await actor("visibility", 60, HOUR);
  if ("ok" in who) return who;
  const result = await setVisibility(who.userId, input);
  if (result.ok) expirePublicViews(who.userId, result.id);
  return result;
}

/** Deletes one of the caller's indices for good. */
export async function deleteIndexAction(input: {
  id: string;
}): Promise<MutationResult<{ id: string; slug: string }>> {
  const who = await actor("delete", 60, HOUR);
  if ("ok" in who) return who;
  const result = await deleteIndex(who.userId, input);
  if (result.ok) expirePublicViews(who.userId, result.id);
  return result;
}

/** Starts the caller's own draft from an index they can see, attributed to the original. */
export async function duplicateIndexAction(input: {
  slug: string;
}): Promise<MutationResult<{ id: string; slug: string; sourceId: string }>> {
  const who = await actor("duplicate", 30, HOUR);
  if ("ok" in who) return who;
  const slug = typeof input?.slug === "string" ? input.slug : "";
  const result = await duplicateIndex(slug, who.userId);
  if (result.ok) {
    expireOwnerViews(who.userId);
    // The source's fork count changed.
    updateTag(indexCacheTag(result.sourceId));
  }
  return result;
}

/**
 * Calculates the builder's preview of an unsaved index. Nothing is stored, so signed-out
 * visitors may use it too; they are limited per address instead of per account.
 */
export async function previewIndexAction(
  input: IndexPreviewInput,
): Promise<MutationResult<{ preview: IndexPreview }>> {
  const viewer = await getViewer();
  const check = viewer
    ? await rateLimit(`index:preview:${viewer.id}`, { limit: 240, windowSeconds: 10 * MINUTE })
    : await rateLimit(`index:preview:ip:${await getClientIp()}`, {
        limit: 60,
        windowSeconds: 10 * MINUTE,
      });
  if (!check.ok) return { ok: false, code: "rate_limited", error: rateLimitMessage(check) };
  return previewIndex(input);
}

/** Whether `/i/<slug>` can be claimed (by `indexId`, when given). */
export async function checkSlugAvailabilityAction(input: {
  slug: string;
  indexId?: string;
}): Promise<MutationResult<SlugAvailability>> {
  const who = await actor("slug", 240, 10 * MINUTE);
  if ("ok" in who) return who;
  return { ok: true, ...(await checkSlugAvailability(input, who.userId)) };
}
