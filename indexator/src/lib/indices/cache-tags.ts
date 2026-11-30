/**
 * Cache tags for index data. A `'use cache'` function that reads indices tags itself with these
 * (`cacheTag(INDICES_CACHE_TAG)`), and every server action that changes an index expires them
 * (`updateTag`), so cached lists and pages never outlive a mutation.
 *
 * Only viewer-independent data may be cached at all: anything that depends on who is looking
 * (private indices, drafts, follow / save / like state) is read at request time.
 */

/** Every list or ranking of public indices. */
export const INDICES_CACHE_TAG = "indices";

/** One index: its page, series and exports. */
export function indexCacheTag(indexId: string): string {
  return `index:${indexId}`;
}

/** The indices of one creator (profile shelves). */
export function userIndicesCacheTag(userId: string): string {
  return `indices:user:${userId}`;
}
