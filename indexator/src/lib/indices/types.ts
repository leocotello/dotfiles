/**
 * Data-transfer types of the index services. Types only, so client components may import them:
 *
 *   import type { IndexCardData } from "@/lib/indices/types";
 *
 * Conventions: weights and returns are fractions (0.05 = 5%), market dates are `YYYY-MM-DD`
 * strings, and a `null` figure means "cannot be shown honestly" (no track record, history shorter
 * than the period) and is rendered as "—", never as zero.
 */

import type { IndexEventRecord } from "../db/schema/indices";
import type { CategorySlug } from "../domain/categories";
import type { IndexColor } from "../domain/colors";
import type { IndexCurrency } from "../domain/currencies";
import type { IndexIconName } from "../domain/icons";
import type { IndexStatus, IndexType, IndexVisibility } from "../domain/methodology";
import type { ConstituentEvidence, IndexEligibility } from "../domain/validators";
import type { MethodologyDescription } from "../engine/methodology";
import type {
  EngineWarning,
  ExposureSlice,
  IndexPoint,
  ISODate,
  PerformanceStats,
  PeriodKey,
  RebalanceFrequency,
  ReturnType,
  WeightingMethod,
} from "../engine/types";
import type { DataProvenance } from "../market/types";

export type { IndexEventRecord } from "../db/schema/indices";

/** The minimal identity every read takes for access control: the signed-in user's id, or `null`. */
export type Viewer = { id: string } | null;

/* ----------------------------------- results ---------------------------------- */

export type FieldErrors = Record<string, string[]>;

/**
 * Why a mutation failed. `not_found` also covers "not yours": a private index never confirms its
 * existence to anyone but its owner. `unauthenticated` and `rate_limited` only come from the
 * server actions.
 */
export type MutationErrorCode =
  "invalid" | "not_found" | "conflict" | "unauthenticated" | "rate_limited";

/** What every mutation returns. Same shape as the auth module's `ActionResult`, plus a code. */
export type MutationResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string; code: MutationErrorCode; fieldErrors?: FieldErrors };

/** The answer of `checkSlugAvailability`. */
export interface SlugAvailability {
  /** The normalised slug that was checked. */
  slug: string;
  available: boolean;
  /** Why it cannot be used, for the form field. */
  reason?: string;
}

/** What `updatePublishedIndex` reports back. */
export interface UpdatePublishedResult {
  id: string;
  slug: string;
  /** `true` when the edit changed the composition or methodology. */
  compositionChanged: boolean;
  /** The version that now holds the composition. */
  version: number;
  /** The date the composition applies from; values before it are untouched. */
  effectiveFrom: ISODate;
}

/* ------------------------------------ cards ----------------------------------- */

export interface IndexCreator {
  id: string;
  username: string;
  displayName: string;
  avatarColor: IndexColor;
  avatarUrl: string | null;
  /** The official Indexator editorial account. */
  isEditorial: boolean;
  /** A seeded, fictional sample profile. */
  isSample: boolean;
}

/** Total-return figures of a card. Always label them TR and, when `provenance.isDemo`, as demo data. */
export interface IndexCardStats {
  /** Date of the last computed value. */
  asOf: ISODate;
  /** Total-return level on `asOf`. */
  value: number;
  change1d: number | null;
  ret1m: number | null;
  retYtd: number | null;
  ret1y: number | null;
  retAll: number | null;
  /** The period `periodReturn` refers to (the list's selected period). */
  period: PeriodKey;
  periodReturn: number | null;
}

export interface IndexViewerState {
  isOwner: boolean;
  following: boolean;
  saved: boolean;
  liked: boolean;
}

export interface IndexCardData {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  category: CategorySlug;
  icon: IndexIconName;
  color: IndexColor;
  currency: IndexCurrency;
  creator: IndexCreator;
  constituentsCount: number;
  /** `null` = no verified track record yet. */
  stats: IndexCardStats | null;
  /** About 40 total-return levels covering the last year; empty without a track record. */
  sparkline: number[];
  followersCount: number;
  likesCount: number;
  isExample: boolean;
  isEditorPick: boolean;
  visibility: IndexVisibility;
  status: IndexStatus;
  publishedAt: Date | null;
  /**
   * The publish date in UTC. Values dated before it are a hypothetical backtest, values from it
   * onwards are live tracking. `null` for a draft: everything is a backtest.
   */
  liveFrom: ISODate | null;
  /** First date with a value; `null` without a track record. */
  effectiveStart: ISODate | null;
  provenance: DataProvenance;
  viewer: IndexViewerState;
}

export interface IndexCardPage {
  items: IndexCardData[];
  /** Pass it back as `cursor` for the next page; `null` on the last page. */
  nextCursor: string | null;
}

/** One filter option of the browse page: a value and how many public indices hold it. */
export interface IndexListFacet {
  value: string;
  count: number;
}

/**
 * Filter options of `listIndexCards` (`getIndexListFacets()`): ISO-2 countries, MICs, sectors and
 * industries of companies held by public, published indices.
 */
export interface IndexListFacets {
  countries: IndexListFacet[];
  markets: IndexListFacet[];
  sectors: IndexListFacet[];
  industries: IndexListFacet[];
}

export type IndexListSort = "trending" | "mostFollowed" | "recent" | "performance" | "relevance";

type OneOrMany<T> = T | readonly T[];

/** Filters and ordering of `listIndexCards`. Every field is optional; unknown values are ignored. */
export interface IndexListQuery {
  /**
   * `public` (default): only public, published indices — what community feeds show.
   * `visible`: everything the viewer may see, i.e. also their own private indices and drafts.
   */
  scope?: "public" | "visible";
  category?: OneOrMany<string>;
  /** ISO-2 headquarters country of at least one constituent. */
  country?: OneOrMany<string>;
  /** MIC of the exchange at least one constituent is listed on, e.g. `XNAS`. */
  market?: OneOrMany<string>;
  /** Sector of at least one constituent. */
  sector?: OneOrMany<string>;
  /** Industry of at least one constituent. */
  industry?: OneOrMany<string>;
  minConstituents?: number;
  maxConstituents?: number;
  /** Published (or, for a draft, created) within the last N days. */
  createdWithinDays?: number;
  ownerId?: string;
  ids?: readonly string[];
  excludeIds?: readonly string[];
  /** Free text: matches name, tagline, tags, category and creator. */
  q?: string;
  isEditorPick?: boolean;
  isExample?: boolean;
  /** Default `trending`, or `relevance` when `q` is given. */
  sort?: IndexListSort;
  /**
   * Period of the `performance` sort and of each card's `stats.periodReturn`. Default `1Y`. The
   * `performance` sort lists only indices whose history covers the whole period.
   */
  period?: PeriodKey;
  /** Default 24, at most 60. */
  limit?: number;
  cursor?: string | null;
}

/** The three shelves of a creator's own indices. */
export type UserIndicesKind = "published" | "private" | "drafts";

export interface CardListOptions {
  period?: PeriodKey;
  limit?: number;
  cursor?: string | null;
}

/** An index a security belongs to, with the security's weight in it. */
export interface SecurityIndexMembership {
  index: IndexCardData;
  targetWeight: number;
  /** Drifted weight on the index's `asOf`; `null` when it is not known yet. */
  currentWeight: number | null;
}

/**
 * The equal-weighted average of the returns of the indices a user follows. It is a summary of
 * index returns, not a portfolio: no money is allocated and nothing is held.
 */
export interface FollowedIndicesSummary {
  /** Followed indices the user can still see. */
  count: number;
  /** How many of them have a track record and enter the averages. */
  withTrackRecord: number;
  /** Latest `asOf` among them. */
  asOf: ISODate | null;
  /** Mean total return per period over the indices that have one; `null` when none has. */
  average: {
    change1d: number | null;
    ret1w: number | null;
    ret1m: number | null;
    ret3m: number | null;
    retYtd: number | null;
    ret1y: number | null;
    retAll: number | null;
  };
  /** How many indices each average is taken over. */
  sampleSize: {
    change1d: number;
    ret1w: number;
    ret1m: number;
    ret3m: number;
    retYtd: number;
    ret1y: number;
    retAll: number;
  };
  /** How many followed indices rose / fell on the latest day. */
  advancers: number;
  decliners: number;
  provenance: DataProvenance;
  /** The sentence that must accompany these figures. */
  disclaimer: string;
}

/* ------------------------------------ detail ---------------------------------- */

export type IndexBadge =
  | "draft"
  | "private"
  | "example"
  | "editor_pick"
  | "editorial"
  | "sample_creator"
  | "forked"
  | "demo_data"
  | "backtest_only";

export interface IndexConstituentRow {
  securityId: string;
  /** Canonical `TICKER.MIC`; the company page lives at `/stocks/<symbol>`. */
  symbol: string;
  ticker: string;
  position: number;
  company: { id: string; slug: string; name: string; description: string; logoUrl: string | null };
  exchange: { mic: string; code: string; name: string };
  sector: string;
  industry: string;
  /** ISO-2 headquarters country. */
  country: string;
  countryName: string;
  /** Trading currency of `price` and `marketCap`. */
  currency: string;
  /** `false` = delisted or withdrawn since it was added. */
  isActive: boolean;
  targetWeight: number;
  /** Drifted weight on the index's `asOf`; `null` until the composition has taken effect. */
  currentWeight: number | null;
  price: number | null;
  /** Latest close against the previous close, as a fraction. */
  change1d: number | null;
  /** In the trading `currency`; for display. */
  marketCap: number | null;
  /**
   * `marketCap` converted to the index currency with the latest FX rate on or before the price
   * date (the conversion market-cap weighting uses), so companies listed in different currencies
   * can be sorted and compared. `null` when the market cap or the rate is unknown.
   */
  marketCapInIndexCurrency: number | null;
  priceAsOf: ISODate | null;
  rationale: string | null;
  evidence: ConstituentEvidence | null;
}

/** The version an index is currently calculated with, while an edited one is pending. */
export interface IndexInForceVersion {
  weightingMethod: WeightingMethod;
  rebalanceFrequency: RebalanceFrequency;
  methodology: MethodologyDescription;
  constituentCount: number;
  /** The date this version applies from. */
  effectiveFrom: ISODate;
  /** Its members with their target and drifted weights, in display order. */
  constituents: IndexConstituentRow[];
}

export interface IndexExposures {
  sector: ExposureSlice[];
  country: ExposureSlice[];
  /** One slice per constituent, largest first; `key` is the security id, `label` the company name. */
  company: ExposureSlice[];
}

export interface ConstituentRef {
  securityId: string;
  symbol: string;
  ticker: string;
  name: string;
}

export interface IndexVersionSummary {
  id: string;
  /** 1, 2, 3… */
  version: number;
  effectiveFrom: ISODate;
  weightingMethod: WeightingMethod;
  rebalanceFrequency: RebalanceFrequency;
  /** What changed, in the creator's words. */
  note: string | null;
  createdAt: Date;
  constituentsCount: number;
  /** Members added / removed compared with the previous version (empty for version 1). */
  added: ConstituentRef[];
  removed: ConstituentRef[];
  isCurrent: boolean;
  /** `true` while the version has not taken effect yet (it applies from `effectiveFrom`). */
  isPending: boolean;
}

/** The performance block: both return types, computed from the same cached series. */
export interface IndexPerformance {
  asOf: ISODate;
  /** First date with a value. */
  effectiveStart: ISODate;
  /** Publish date; `null` for a draft. Values before it are a hypothetical backtest. */
  liveFrom: ISODate | null;
  /** `true` when the series contains values dated before `liveFrom` (or is all backtest). */
  hasBacktest: boolean;
  /** `true` when the series contains values dated on or after `liveFrom`. */
  hasLive: boolean;
  total: PerformanceStats;
  price: PerformanceStats;
}

export interface IndexBenchmarkInfo {
  id: string;
  name: string;
  shortName: string;
  proxyTicker: string;
  proxySymbol: string;
  /** "tracked via SPY (ETF proxy)" — show it wherever the benchmark is shown. */
  note: string;
}

export interface IndexAttribution {
  slug: string;
  name: string;
  creator: Pick<IndexCreator, "username" | "displayName">;
}

export interface IndexDetail {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  thesis: string;
  category: CategorySlug;
  tags: string[];
  icon: IndexIconName;
  color: IndexColor;
  type: IndexType;
  visibility: IndexVisibility;
  status: IndexStatus;
  isExample: boolean;
  isEditorPick: boolean;
  baseValue: number;
  /** Requested backtest start. */
  startDate: ISODate;
  currency: IndexCurrency;
  defaultReturnType: ReturnType;
  eligibility: IndexEligibility | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /** `bio` is empty when the creator has none, or keeps a private profile and is not the viewer. */
  creator: IndexCreator & { bio: string };
  badges: IndexBadge[];
  benchmark: IndexBenchmarkInfo | null;
  /** `false` = show "No verified track record yet" with `trackRecordReason`. */
  hasTrackRecord: boolean;
  trackRecordReason: string | null;
  performance: IndexPerformance | null;
  provenance: DataProvenance;
  /**
   * Which version each field describes. `weightingMethod`, `rebalanceFrequency`, `constituents`,
   * `methodology`, `compositionPending` and `compositionEffectiveFrom` describe the **newest**
   * version (what the creator last saved). The level, `performance`, `exposures` and `events` are
   * always those of the version **in force**. The two are the same version unless
   * `compositionPending` is true; then `inForce` describes the one the figures belong to.
   */
  weightingMethod: WeightingMethod;
  rebalanceFrequency: RebalanceFrequency;
  /**
   * The newest version's members in display order. While `compositionPending`, their
   * `currentWeight` is `null` (they have no drifted weight yet); see `inForce.constituents`.
   */
  constituents: IndexConstituentRow[];
  /** `true` while the listed composition has not taken effect yet. */
  compositionPending: boolean;
  /** The date the listed composition applies from. */
  compositionEffectiveFrom: ISODate | null;
  /**
   * The version the level, returns and `exposures` were calculated with, while a newer one waits
   * for its effective date. Non-null exactly when `compositionPending` is true and an earlier
   * version is in force (a first version that has not started yet has no predecessor).
   */
  inForce: IndexInForceVersion | null;
  /**
   * Weights of the version in force: its drifted weights on `performance.asOf` once computed
   * ("Current weights · as of <date>"), otherwise its targets. Never the pending version's.
   */
  exposures: IndexExposures;
  /** Describes the newest version; `inForce.methodology` describes the one in force. */
  methodology: MethodologyDescription;
  warnings: EngineWarning[];
  /** Newest first. */
  versions: IndexVersionSummary[];
  /** The calculation's audit log, newest first. */
  events: IndexEventRecord[];
  counts: { followers: number; likes: number; comments: number; saves: number; forks: number };
  viewer: IndexViewerState & { isSignedIn: boolean };
  /** The index this one was duplicated from; `null` when there is none or the viewer cannot see it. */
  forkedFrom: IndexAttribution | null;
  similar: IndexCardData[];
}

/* ------------------------------------ series ---------------------------------- */

export interface IndexSeriesPoint {
  date: ISODate;
  value: number;
  /** `true` = hypothetical backtest (dated before the index was published). */
  isBacktest: boolean;
}

export interface IndexSeriesBenchmark extends IndexBenchmarkInfo {
  currency: string;
  /** Aligned with the index dates and rebased to the index level on the first common date. */
  points: { date: ISODate; value: number }[];
  /** The benchmark's return over the drawn window. */
  periodReturn: number | null;
}

/**
 * The latest session's path of the index, derived from its constituents' intraday prices and
 * scaled so that it starts at the previous close and ends at the official close.
 */
export interface IndexIntraday {
  /** Trading date the session belongs to. */
  date: ISODate;
  previousClose: number;
  points: { time: string; value: number }[];
}

export interface IndexSeriesOptions {
  /** Default `1Y`. */
  period?: PeriodKey;
  /** Default: the index's `defaultReturnType`. */
  returnType?: ReturnType;
  /** `true` = the index's own benchmark; a benchmark id = that benchmark. */
  withBenchmark?: boolean | string;
}

export interface IndexSeries {
  indexId: string;
  slug: string;
  period: PeriodKey;
  returnType: ReturnType;
  currency: IndexCurrency;
  hasTrackRecord: boolean;
  /** Daily levels, starting at the period's anchor point. */
  points: IndexSeriesPoint[];
  asOf: ISODate | null;
  /** The index's return over the drawn window; `null` when history is shorter than the period. */
  periodReturn: number | null;
  /** Publish date; `null` for a draft (everything is a backtest). */
  liveFrom: ISODate | null;
  /**
   * The backtest / live boundary inside `points`: the date of the first live point, or `null`
   * when the window holds no live point. Equal to the first date when the whole window is live.
   */
  firstLiveDate: ISODate | null;
  benchmark: IndexSeriesBenchmark | null;
  /** Only for the `1D` period, and only when the data provider has intraday prices. */
  intraday: IndexIntraday | null;
  provenance: DataProvenance;
}

/* ------------------------------------ compare --------------------------------- */

export interface ComparedIndex {
  id: string;
  slug: string;
  name: string;
  color: IndexColor;
  icon: IndexIconName;
  currency: IndexCurrency;
  creator: Pick<IndexCreator, "username" | "displayName">;
  constituentsCount: number;
  liveFrom: ISODate | null;
  effectiveStart: ISODate | null;
  /** Rebased to 100 on the comparison's common start date. */
  points: IndexSeriesPoint[];
  /** Return over the common window. */
  windowReturn: number | null;
  /** Statistics of the index's whole history for the chosen return type; `null` without a track record. */
  stats: PerformanceStats | null;
  provenance: DataProvenance;
}

export interface IndexComparison {
  period: PeriodKey;
  returnType: ReturnType;
  /** First date all compared indices have a value for within the period. */
  commonStart: ISODate | null;
  asOf: ISODate | null;
  indices: ComparedIndex[];
  /** One entry per pair: the share of weight both indices hold in the same companies (0..1). */
  overlaps: { a: string; b: string; overlap: number; sharedConstituents: number }[];
  /** Requested slugs that do not exist or are not visible to the viewer. */
  notFound: string[];
}

/* -------------------------------------- csv ----------------------------------- */

export type IndexCsvKind = "constituents" | "values";

export interface IndexCsv {
  filename: string;
  /**
   * UTF-8 text: `# ` note lines (what the file is, its data source, what the columns mean), then
   * a header row, then the data. Every note line is a single cell.
   */
  content: string;
}

/* ------------------------------------- edit ----------------------------------- */

export interface EditableConstituent {
  securityId: string;
  symbol: string;
  ticker: string;
  name: string;
  logoUrl: string | null;
  exchangeCode: string;
  mic: string;
  sector: string;
  country: string;
  currency: string;
  /** `false` = it can no longer be selected; publishing requires removing it. */
  isSelectable: boolean;
  targetWeight: number;
  rationale: string;
  evidence: ConstituentEvidence | null;
}

/** Everything the builder needs to edit an index its user owns. */
export interface IndexEditData {
  id: string;
  slug: string;
  status: IndexStatus;
  visibility: IndexVisibility;
  name: string;
  tagline: string;
  thesis: string;
  /** `null` = a draft whose creator has not chosen a category yet. */
  category: CategorySlug | null;
  tags: string[];
  icon: IndexIconName;
  color: IndexColor;
  weightingMethod: WeightingMethod;
  rebalanceFrequency: RebalanceFrequency;
  startDate: ISODate;
  currency: IndexCurrency;
  benchmarkId: string | null;
  defaultReturnType: ReturnType;
  eligibility: IndexEligibility | null;
  constituents: EditableConstituent[];
  publishedAt: Date | null;
  /** Number of composition versions so far. */
  versionCount: number;
  forkedFrom: IndexAttribution | null;
}

/* ------------------------------------ compute --------------------------------- */

export interface IndexComputeResult {
  indexId: string;
  /**
   * `computed` = values and statistics were rewritten; `fresh` = the cache was already current;
   * `no_data` = nothing could be computed (no constituents, or no prices on or after the start
   * date); `missing` = the index does not exist.
   */
  status: "computed" | "fresh" | "no_data" | "missing";
  /** Date of the last value; `null` when there is none. */
  asOf: ISODate | null;
  /** Daily values written by this call (0 unless `status` is `computed`). */
  points: number;
}

export interface RefreshReport {
  total: number;
  computed: number;
  fresh: number;
  noData: number;
  failed: { indexId: string; error: string }[];
}

/** The builder's preview of an unsaved index. Nothing is stored. */
export interface IndexPreview {
  /** `false` = show "No verified track record yet" with `trackRecordReason`; `points` is then empty. */
  hasTrackRecord: boolean;
  trackRecordReason: string | null;
  /**
   * Every daily level, exactly as a published index stores them. Never thinned: period returns
   * are read from this series, so a missing look-back date would change them.
   */
  points: IndexPoint[];
  effectiveStart: ISODate | null;
  asOf: ISODate | null;
  stats: { total: PerformanceStats; price: PerformanceStats } | null;
  events: IndexEventRecord[];
  warnings: EngineWarning[];
  constituents: {
    securityId: string;
    symbol: string;
    ticker: string;
    name: string;
    targetWeight: number;
    /** Drifted weight on `asOf`; `null` without a track record. */
    currentWeight: number | null;
  }[];
  exposures: IndexExposures;
  methodology: MethodologyDescription;
  provenance: DataProvenance;
}
