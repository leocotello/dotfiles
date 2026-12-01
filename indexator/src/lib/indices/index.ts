/**
 * Indices (APPLICATION layer, server-only): index CRUD, access control, computing and caching
 * values, and every query the pages need. It ties the market data (`@/lib/market`) to the
 * methodology (`@/lib/engine`).
 *
 *   import { getIndexDetail, listIndexCards, type IndexCardData } from "@/lib/indices";
 *
 * ACCESS CONTROL — every read takes a `Viewer` (`{ id } | null`, from `getViewer()`) and returns
 * `null` / leaves out whatever that viewer may not see: an index is visible to its owner, and to
 * everyone else only when it is public AND published. Callers turn `null` into `notFound()`.
 * Every mutation takes the acting user's id and treats "not yours" as "not found".
 *
 * REQUEST TIME — every read and every compute function depends on the clock and the database, so
 * each one marks itself with Next's `io()` before touching either: nothing of it can end up in a
 * static shell, a build or a prefetch. Call them inside `<Suspense>`; no `await connection()` is
 * needed. Inside `'use cache'` they run (the marker is a no-op there), which is only safe for the
 * guest view: pass `viewer = null`, tag with `./cache-tags`, never cache a signed-in viewer's read.
 *
 * FIGURES — returns and weights are fractions; `null` means "cannot be shown honestly" (render
 * "—"). `stats: null` / `hasTrackRecord: false` mean "No verified track record yet". Every DTO
 * with figures carries a `provenance` (`isDemo`, `source`, `asOf`) and the backtest / live
 * boundary (`liveFrom`); card and stats figures are total return unless named otherwise.
 *
 * Related entry points
 * - `@/lib/indices/actions`    — server actions (`'use server'`) wrapping the mutations.
 * - `@/lib/indices/types`      — every DTO, type-only, importable from client components.
 * - `@/lib/indices/schemas`    — zod schemas and limits shared with client forms,
 *                                `parseIndexListParams` for URL search params.
 * - `@/lib/indices/cache-tags` — tags to use with `cacheTag` when caching viewer-independent reads.
 */

import "server-only";

/* ----------------------------------- access ------------------------------------ */

export {
  /** `true` when the viewer owns the index. */
  canEditIndex,
  /** `true` when the viewer may see the index (owner, or public and published). */
  canViewIndex,
  /** The index at a slug when the viewer may see it, else `null`. */
  findVisibleIndexBySlug,
  /** The index with an id when the viewer may see it, else `null`. */
  findVisibleIndexById,
  /** `true` for an index anyone may see. */
  isPubliclyVisible,
  /** SQL predicate "public and published", for queries of other modules that join `indices`. */
  publiclyVisible,
  /** SQL predicate "visible to this viewer". Every query on indices for a viewer must include it. */
  visibleToViewer,
} from "./access";

/* ----------------------------------- queries ----------------------------------- */

export {
  /** `getIndexDetail(slug, viewer)` → everything the index page shows, or `null`. */
  getIndexDetail,
  /** `getIndexSeries(slug, viewer, { period, returnType, withBenchmark })` → chart data, or `null`. */
  getIndexSeries,
  /** `compareIndices(slugs, viewer, { period, returnType })` → rebased series, stats, weight overlap. */
  compareIndices,
  /** `getIndexCsv(slug, viewer, "constituents" | "values")` → `{ filename, content }`, or `null`. */
  getIndexCsv,
  /** `getIndexForEdit(slug, userId)` → the builder's payload; `null` for anyone but the owner. */
  getIndexForEdit,
} from "./queries";

export {
  /** `listIndexCards(query, viewer)` → `{ items, nextCursor }` with filters and sorts in SQL. */
  listIndexCards,
  /** `countIndexCards(query, viewer)` → how many indices that list holds across all pages. */
  countIndexCards,
  /** `getIndexListFacets()` → countries, markets, sectors, industries held by public indices. */
  getIndexListFacets,
  /** `getIndexCard(slug, viewer)` → one index as a card (metadata, share image, pickers), or `null`. */
  getIndexCard,
  /** `getUserIndices(ownerId, viewer, "published" | "private" | "drafts")` → a creator's shelf. */
  getUserIndices,
  /** `getFollowedIndices(userId)` → the user's own Following shelf. */
  getFollowedIndices,
  /** `getProfileFollowedIndices(userId, viewer)` → someone's followed indices as `viewer` may see them. */
  getProfileFollowedIndices,
  /** `getSavedIndices(userId)` → the user's own Saved shelf. */
  getSavedIndices,
  /** `getSimilarIndices(index, viewer)` → public indices sharing companies or the category. */
  getSimilarIndices,
  /** `getSecurityIndexMemberships(securityId, viewer)` → indices holding a security, with its weight. */
  getSecurityIndexMemberships,
  /** `getFollowedIndicesSummary(userId)` → equal-weighted average of followed indices' returns. */
  getFollowedIndicesSummary,
} from "./cards";

/* ----------------------------------- compute ----------------------------------- */

export {
  /** Recomputes an index and replaces its cached series and statistics atomically. */
  computeIndex,
  /** Recomputes an index only when its cache is missing or stale. Reads call it themselves. */
  ensureIndexFresh,
  /** Recomputes every published index; for the scheduled refresh / refresh script. */
  refreshAllIndices,
  /** Brings all published indices to the latest trading date once per day (demo provider only). */
  ensureListedIndicesFresh,
  /** `previewIndex(draft)` → the builder's preview of an unsaved index; writes nothing. */
  previewIndex,
  /** The engine `IndexSpec` of an index: one segment per version in force. */
  buildIndexSpec,
  /** The publish date in UTC (the backtest / live boundary), or `null` for a draft. */
  liveFromOf,
} from "./compute";

/* ---------------------------------- mutations ---------------------------------- */

export {
  /** `saveDraft(userId, input)` → creates or updates a draft. */
  saveDraft,
  /** `publishIndex(userId, { id, visibility, slug? })` → validates, publishes, computes. */
  publishIndex,
  /** `updatePublishedIndex(userId, input)` → metadata in place; composition as a new version. */
  updatePublishedIndex,
  /** `setVisibility(userId, { id, visibility })` → public ↔ private for a published index. */
  setVisibility,
  /** `deleteIndex(userId, { id })` → removes an index and everything attached to it. */
  deleteIndex,
  /** `duplicateIndex(sourceSlug, userId)` → a new draft attributed to the source. */
  duplicateIndex,
  /**
   * `checkSlugAvailability({ slug, indexId? }, userId?)` → whether `/i/<slug>` can be claimed.
   * `indexId` only counts for an index `userId` owns.
   */
  checkSlugAvailability,
  /** A free, valid address suggested from an index name. */
  suggestIndexSlug,
} from "./mutations";

/* ------------------------------ schemas and cache tags ------------------------- */

export {
  DEFAULT_CARD_LIMIT,
  DEFAULT_CARD_PERIOD,
  EARLIEST_START_DATE,
  MAX_CARD_LIMIT,
  MAX_COMPARED_INDICES,
  MAX_INDEX_CONSTITUENTS,
  MIN_PUBLISH_CONSTITUENTS,
  /** Turns URL search params into an `IndexListQuery`, dropping anything invalid. */
  parseIndexListParams,
} from "./schemas";
export type {
  IndexDraftInput,
  IndexPreviewInput,
  IndexUpdateInput,
  PublishIndexInput,
  SetVisibilityInput,
} from "./schemas";

export { indexCacheTag, INDICES_CACHE_TAG, userIndicesCacheTag } from "./cache-tags";

/* ------------------------------------- types ----------------------------------- */

export type {
  CardListOptions,
  ComparedIndex,
  ConstituentRef,
  EditableConstituent,
  FieldErrors,
  FollowedIndicesSummary,
  IndexAttribution,
  IndexBadge,
  IndexBenchmarkInfo,
  IndexCardData,
  IndexCardPage,
  IndexCardStats,
  IndexComparison,
  IndexComputeResult,
  IndexConstituentRow,
  IndexCreator,
  IndexCsv,
  IndexCsvKind,
  IndexDetail,
  IndexEditData,
  IndexEventRecord,
  IndexExposures,
  IndexIntraday,
  IndexListFacet,
  IndexListFacets,
  IndexListQuery,
  IndexListSort,
  IndexPerformance,
  IndexPreview,
  IndexSeries,
  IndexSeriesBenchmark,
  IndexSeriesOptions,
  IndexSeriesPoint,
  IndexVersionSummary,
  IndexViewerState,
  MutationErrorCode,
  MutationResult,
  RefreshReport,
  SecurityIndexMembership,
  SlugAvailability,
  UpdatePublishedResult,
  UserIndicesKind,
  Viewer,
} from "./types";
