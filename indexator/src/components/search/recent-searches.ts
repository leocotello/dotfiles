/**
 * Recent searches of this browser (the palette's "Recent" group). Stored in localStorage only:
 * they never leave the device, and storage may be unavailable (private windows), so every access
 * is guarded and failure simply means "no recent searches".
 */

export const RECENT_SEARCHES_KEY = "indexator:recent-searches";
export const MAX_RECENT_SEARCHES = 6;
const MAX_QUERY_LENGTH = 120;

/** `query` first, case-insensitive duplicates removed, at most `MAX_RECENT_SEARCHES`. */
export function addRecentSearch(list: readonly string[], query: string): string[] {
  const entry = query.trim().replace(/\s+/g, " ").slice(0, MAX_QUERY_LENGTH);
  if (!entry) return [...list];
  const key = entry.toLowerCase();
  return [entry, ...list.filter((item) => item.toLowerCase() !== key)].slice(
    0,
    MAX_RECENT_SEARCHES,
  );
}

/** Whatever was stored, reduced to a clean list of strings. */
export function parseRecentSearches(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const items = value.filter((item): item is string => typeof item === "string");
    // Folding from the end keeps the first occurrence of a duplicate in its place.
    return items.reduceRight<string[]>((list, item) => addRecentSearch(list, item), []);
  } catch {
    return [];
  }
}

export function readRecentSearches(): string[] {
  try {
    return parseRecentSearches(window.localStorage.getItem(RECENT_SEARCHES_KEY));
  } catch {
    return [];
  }
}

export function writeRecentSearches(list: readonly string[]): void {
  try {
    if (list.length) window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list));
    else window.localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Storage blocked or full: recent searches are a convenience, nothing to recover.
  }
}
