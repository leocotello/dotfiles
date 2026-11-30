/**
 * What a search engine may list: public, published indices and public profiles.
 *
 * Signed-out view only — nothing here depends on a viewer. A private or draft index and a private
 * profile never appear, so the sitemap cannot reveal that they exist.
 */

import "server-only";

import { asc, eq } from "drizzle-orm";

import { db, indices, users } from "@/lib/db";
import { publiclyVisible } from "@/lib/indices";
import { requestTime } from "@/lib/indices/request-time";

export interface SitemapIndexEntry {
  slug: string;
  updatedAt: Date;
}

export interface SitemapProfileEntry {
  username: string;
  updatedAt: Date;
}

export interface SitemapEntries {
  /** Public, published indices, by slug. */
  indices: SitemapIndexEntry[];
  /** Users whose profile is public, by username. */
  profiles: SitemapProfileEntry[];
}

/** Every public index and public profile, for `sitemap.xml`. */
export async function listSitemapEntries(): Promise<SitemapEntries> {
  await requestTime();
  const [indexRows, profileRows] = await Promise.all([
    db
      .select({ slug: indices.slug, updatedAt: indices.updatedAt })
      .from(indices)
      .where(publiclyVisible())
      .orderBy(asc(indices.slug)),
    db
      .select({ username: users.username, updatedAt: users.updatedAt })
      .from(users)
      .where(eq(users.isPrivate, false))
      .orderBy(asc(users.username)),
  ]);
  return { indices: indexRows, profiles: profileRows };
}
