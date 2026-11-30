import type { MetadataRoute } from "next";

import { absoluteUrl } from "@/lib/config/env";
import { CATEGORIES } from "@/lib/domain/categories";
import { listSitemapEntries } from "@/lib/social";

/** Public pages that exist for everyone, whatever is in the database. */
const STATIC_ROUTES: readonly {
  path: string;
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]["changeFrequency"]>;
  priority: number;
}[] = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/explore", changeFrequency: "daily", priority: 0.9 },
  { path: "/explore/all", changeFrequency: "daily", priority: 0.7 },
  { path: "/about/methodology", changeFrequency: "monthly", priority: 0.5 },
  { path: "/about/data", changeFrequency: "monthly", priority: 0.5 },
  { path: "/plans", changeFrequency: "monthly", priority: 0.4 },
  { path: "/legal/disclaimer", changeFrequency: "yearly", priority: 0.3 },
  { path: "/legal/terms", changeFrequency: "yearly", priority: 0.3 },
  { path: "/legal/privacy", changeFrequency: "yearly", priority: 0.3 },
];

/**
 * Static routes, category pages, every public published index and every public profile.
 * `listSitemapEntries` reads the database at request time, so the sitemap is generated per
 * request instead of being frozen at build time; private indices, drafts and private profiles
 * never appear.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { indices, profiles } = await listSitemapEntries();
  return [
    ...STATIC_ROUTES.map((route) => ({
      url: absoluteUrl(route.path),
      changeFrequency: route.changeFrequency,
      priority: route.priority,
    })),
    ...CATEGORIES.map((category) => ({
      url: absoluteUrl(`/explore/${category.slug}`),
      changeFrequency: "daily" as const,
      priority: 0.6,
    })),
    ...indices.map((entry) => ({
      url: absoluteUrl(`/i/${entry.slug}`),
      lastModified: entry.updatedAt,
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
    ...profiles.map((entry) => ({
      url: absoluteUrl(`/u/${entry.username}`),
      lastModified: entry.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.5,
    })),
  ];
}
