/**
 * Universal search (server-only).
 *
 *   import { searchAll } from "@/lib/search";
 *   const results = await searchAll(q, await getViewer(), { limit: 5, scope: "all" });
 *
 * - `searchAll(q, viewer, { limit?, scope? })` → `SearchResults`: four groups (companies,
 *   indices, creators, categories), each ranked exact → prefix → word prefix → substring with
 *   popularity as tie-break; accent- and case-insensitive; `%` / `_` are literal. An empty query
 *   returns suggestions (`isSuggestions: true`: trending indices, popular categories, popular
 *   companies).
 * - `getSearchSuggestions(viewer, options)` → the empty-query result directly.
 * - Privacy: only indices `viewer` may see (their own private indices and drafts included for
 *   them); private profiles are found by their exact username only, without a follower count.
 * - Request time: reads await the `io()` marker, so call them inside `<Suspense>`; never cache a
 *   result for a signed-in viewer.
 *
 * Related entry points: `@/lib/search/types` (DTOs, `SEARCH_SCOPES`, client-safe),
 * `@/lib/search/schemas` (`parseSearchParams` for `/search` and the route), and the autocomplete
 * route `GET /api/search?q=&scope=&limit=`.
 */

import "server-only";

export {
  DEFAULT_SEARCH_LIMIT,
  getSearchSuggestions,
  MAX_SEARCH_LIMIT,
  normalizeQuery,
  SEARCH_QUERY_MAX,
  searchAll,
  type SearchOptions,
} from "./search";
export { foldText } from "./fold";
export { parseSearchParams, type SearchParams } from "./schemas";
export {
  SEARCH_SCOPES,
  type SearchCategory,
  type SearchCompany,
  type SearchCreator,
  type SearchIndex,
  type SearchResults,
  type SearchScope,
} from "./types";
