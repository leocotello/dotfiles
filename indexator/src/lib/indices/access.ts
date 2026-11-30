/**
 * Access control for indices. One rule, used by every read and every mutation:
 *
 *   - the owner can always see and edit their index;
 *   - everyone else can see it only when it is `public` AND `published`;
 *   - nobody else can edit it.
 *
 * Anything that is not visible is reported as "not found" (`null`), never as "forbidden", so a
 * private index or a draft does not confirm its existence to anyone but its owner.
 */

import "server-only";

import { and, eq, or, type AnyColumn, type SQL } from "drizzle-orm";

import { db, indices, type Index } from "@/lib/db";
import { isValidSlug } from "@/lib/utils/slug";

import { requestTime } from "./request-time";
import type { Viewer } from "./types";

export type { Viewer } from "./types";

type AccessFields = Pick<Index, "ownerId" | "visibility" | "status">;

/** The access columns of `indices` or of an alias of it (for self-joins). */
interface AccessColumns {
  ownerId: AnyColumn;
  visibility: AnyColumn;
  status: AnyColumn;
}

/** `true` for an index anyone may see: public and published. */
export function isPubliclyVisible(index: Pick<Index, "visibility" | "status">): boolean {
  return index.visibility === "public" && index.status === "published";
}

export function canViewIndex(index: AccessFields, viewer: Viewer): boolean {
  return isPubliclyVisible(index) || canEditIndex(index, viewer);
}

export function canEditIndex(index: Pick<Index, "ownerId">, viewer: Viewer): boolean {
  return viewer !== null && viewer.id === index.ownerId;
}

/** SQL for "public and published". Pass an alias of `indices` when the query joins it twice. */
export function publiclyVisible(table: AccessColumns = indices): SQL {
  return and(eq(table.visibility, "public"), eq(table.status, "published")) as SQL;
}

/**
 * SQL for "visible to this viewer": public and published, or owned by the viewer. Every query
 * that returns, counts or joins indices on behalf of a viewer must include it.
 */
export function visibleToViewer(viewer: Viewer, table: AccessColumns = indices): SQL {
  const isPublic = publiclyVisible(table);
  return viewer ? (or(isPublic, eq(table.ownerId, viewer.id)) as SQL) : isPublic;
}

/** The stored form of a slug taken from a URL, or `null` when it cannot be one. */
export function normalizeSlug(slug: string): string | null {
  const normalized = slug.trim().toLowerCase();
  return isValidSlug(normalized) ? normalized : null;
}

/** The index at `/i/<slug>` when the viewer may see it, otherwise `null`. */
export async function findVisibleIndexBySlug(slug: string, viewer: Viewer): Promise<Index | null> {
  const normalized = normalizeSlug(slug);
  if (!normalized) return null;
  await requestTime();
  const [row] = await db
    .select()
    .from(indices)
    .where(and(eq(indices.slug, normalized), visibleToViewer(viewer)))
    .limit(1);
  return row ?? null;
}

/** The index with this id when the viewer may see it, otherwise `null`. */
export async function findVisibleIndexById(id: string, viewer: Viewer): Promise<Index | null> {
  await requestTime();
  const [row] = await db
    .select()
    .from(indices)
    .where(and(eq(indices.id, id), visibleToViewer(viewer)))
    .limit(1);
  return row ?? null;
}

/** The index with this id when `userId` owns it, otherwise `null`. */
export async function findOwnedIndex(id: string, userId: string): Promise<Index | null> {
  const [row] = await db
    .select()
    .from(indices)
    .where(and(eq(indices.id, id), eq(indices.ownerId, userId)))
    .limit(1);
  return row ?? null;
}
