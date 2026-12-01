/**
 * Indices: the index itself, its versioned methodology + composition, and the caches of its
 * computed series and summary statistics.
 *
 * Who can see an index is decided by three columns of `indices`:
 *   - the owner (`ownerId`) always can;
 *   - everyone else only when `visibility = 'public'` AND `status = 'published'`.
 * Drafts and private indices are owner-only everywhere (pages, lists, search, counts, exports).
 */

import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

import type { CategorySlug } from "../../domain/categories";
import { DEFAULT_INDEX_COLOR, type IndexColor } from "../../domain/colors";
import { DEFAULT_INDEX_CURRENCY, type IndexCurrency } from "../../domain/currencies";
import { DEFAULT_INDEX_ICON, type IndexIconName } from "../../domain/icons";
import {
  BASE_INDEX_VALUE,
  DEFAULT_REBALANCE_FREQUENCY,
  DEFAULT_RETURN_TYPE,
  DEFAULT_WEIGHTING_METHOD,
  INDEX_STATUSES,
  INDEX_TYPES,
  INDEX_VISIBILITIES,
  REBALANCE_FREQUENCY_IDS,
  RETURN_TYPE_IDS,
  WEIGHTING_METHOD_IDS,
} from "../../domain/methodology";
import type { ConstituentEvidence, IndexEligibility } from "../../domain/validators";
import type { EngineWarning, ExposureSlice, IndexEvent, ISODate } from "../../engine/types";
import { users } from "./accounts";
import {
  boolean,
  createdAt,
  id,
  isoDateShape,
  json,
  jsonDefault,
  notBlank,
  oneOf,
  timestamp,
  updatedAt,
} from "./columns";
import { benchmarks, securities } from "./market";

/** Selection criteria of a rules-based index. Reserved: only curated indices exist today. */
export type IndexRules = Record<string, unknown>;

/** One entry of the calculation's audit log as it is stored: the event without its weight snapshot. */
export type IndexEventRecord = Pick<IndexEvent, "date" | "type" | "note">;

export const indices = sqliteTable(
  "indices",
  {
    id: id(),
    /** The custom URL: `/i/<slug>`. Lower-case, 3–60 chars. */
    slug: text("slug").notNull(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Short description shown on cards (≤ 160 chars). */
    tagline: text("tagline").notNull().default(""),
    /** The creator's long-form thesis. */
    thesis: text("thesis").notNull().default(""),
    category: text("category").$type<CategorySlug>().notNull(),
    /**
     * `false` while a draft's creator has not picked a category: `category` then only holds a
     * placeholder that must never be shown as their choice, and the draft cannot be published.
     */
    categoryChosen: boolean("category_chosen").notNull().default(true),
    tags: json("tags").$type<string[]>().notNull().default(jsonDefault([])),
    icon: text("icon").$type<IndexIconName>().notNull().default(DEFAULT_INDEX_ICON),
    color: text("color").$type<IndexColor>().notNull().default(DEFAULT_INDEX_COLOR),
    type: text("type", { enum: INDEX_TYPES }).notNull().default("curated"),
    rules: json("rules").$type<IndexRules>(),
    /** Fails closed: a new index is private until someone chooses otherwise. */
    visibility: text("visibility", { enum: INDEX_VISIBILITIES }).notNull().default("private"),
    status: text("status", { enum: INDEX_STATUSES }).notNull().default("draft"),
    /** Seeded example index (labelled as such in the UI). */
    isExample: boolean("is_example").notNull().default(false),
    isEditorPick: boolean("is_editor_pick").notNull().default(false),
    /** The index this one was duplicated from (attribution). Cleared if the original is deleted. */
    forkedFromId: text("forked_from_id").references((): AnySQLiteColumn => indices.id, {
      onDelete: "set null",
    }),
    baseValue: real("base_value").notNull().default(BASE_INDEX_VALUE),
    /** Requested backtest start. */
    startDate: text("start_date").$type<ISODate>().notNull(),
    /** Currency the index level is expressed in. */
    currency: text("currency").$type<IndexCurrency>().notNull().default(DEFAULT_INDEX_CURRENCY),
    benchmarkId: text("benchmark_id").references(() => benchmarks.id, { onDelete: "set null" }),
    defaultReturnType: text("default_return_type", { enum: RETURN_TYPE_IDS })
      .notNull()
      .default(DEFAULT_RETURN_TYPE),
    /** The explicit membership rule, when the theme rests on a factual claim about its members. */
    eligibility: json("eligibility").$type<IndexEligibility>(),
    /** The version new values are computed with. `null` only while the first version is being created. */
    currentVersionId: text("current_version_id").references(
      (): AnySQLiteColumn => indexVersions.id,
      { onDelete: "set null" },
    ),
    /**
     * Live inception. Values dated before it are a hypothetical backtest, values from it onwards
     * are live tracking. `null` until first published.
     */
    publishedAt: timestamp("published_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("indices_slug_unique").on(table.slug),
    index("indices_owner_idx").on(table.ownerId, table.status, table.updatedAt),
    index("indices_public_idx").on(table.visibility, table.status, table.publishedAt),
    index("indices_category_idx").on(table.category, table.visibility, table.status),
    index("indices_editor_pick_idx").on(table.isEditorPick),
    index("indices_example_idx").on(table.isExample),
    index("indices_forked_from_idx").on(table.forkedFromId),
    index("indices_benchmark_idx").on(table.benchmarkId),
    index("indices_current_version_idx").on(table.currentVersionId),
    index("indices_created_at_idx").on(table.createdAt),
    notBlank("indices_name_not_blank", table.name),
    check(
      "indices_slug_format",
      sql`${table.slug} = lower(${table.slug}) and length(${table.slug}) between 3 and 60`,
    ),
    check("indices_base_value_positive", sql`${table.baseValue} > 0`),
    isoDateShape("indices_start_date_shape", table.startDate),
    oneOf("indices_type_valid", table.type, INDEX_TYPES),
    oneOf("indices_visibility_valid", table.visibility, INDEX_VISIBILITIES),
    oneOf("indices_status_valid", table.status, INDEX_STATUSES),
    oneOf("indices_default_return_type_valid", table.defaultReturnType, RETURN_TYPE_IDS),
    check(
      "indices_published_has_date",
      sql`${table.status} <> 'published' or ${table.publishedAt} is not null`,
    ),
  ],
);

/**
 * A methodology + composition snapshot. Drafts edit version 1 in place; editing a *published*
 * index adds a version effective the next trading day, so published history is never rewritten.
 */
export const indexVersions = sqliteTable(
  "index_versions",
  {
    id: id(),
    indexId: text("index_id")
      .notNull()
      .references(() => indices.id, { onDelete: "cascade" }),
    /** 1, 2, 3… within the index. */
    version: integer("version").notNull(),
    /** First date this version applies to (the engine switches on the first trading day ≥ it). */
    effectiveFrom: text("effective_from").$type<ISODate>().notNull(),
    weightingMethod: text("weighting_method", { enum: WEIGHTING_METHOD_IDS })
      .notNull()
      .default(DEFAULT_WEIGHTING_METHOD),
    rebalanceFrequency: text("rebalance_frequency", { enum: REBALANCE_FREQUENCY_IDS })
      .notNull()
      .default(DEFAULT_REBALANCE_FREQUENCY),
    /** What changed in this version, in the creator's words. */
    note: text("note"),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("index_versions_index_version_unique").on(table.indexId, table.version),
    index("index_versions_effective_from_idx").on(table.indexId, table.effectiveFrom),
    check("index_versions_version_positive", sql`${table.version} >= 1`),
    isoDateShape("index_versions_effective_from_shape", table.effectiveFrom),
    oneOf("index_versions_weighting_method_valid", table.weightingMethod, WEIGHTING_METHOD_IDS),
    oneOf(
      "index_versions_rebalance_frequency_valid",
      table.rebalanceFrequency,
      REBALANCE_FREQUENCY_IDS,
    ),
  ],
);

export const indexConstituents = sqliteTable(
  "index_constituents",
  {
    versionId: text("version_id")
      .notNull()
      .references(() => indexVersions.id, { onDelete: "cascade" }),
    /** A security that is part of any index version cannot be deleted. */
    securityId: text("security_id")
      .notNull()
      .references(() => securities.id, { onDelete: "restrict" }),
    /**
     * Target weight as a fraction (0..1), stored for every weighting method: the entered weight
     * for `custom`, 1/n for `equal`, the weight at save time for `market_cap` (the engine
     * recomputes market-cap weights at each rebalance). Sums to 1 within a version.
     */
    targetWeight: real("target_weight").notNull(),
    /** Display order within the version, starting at 0. */
    position: integer("position").notNull().default(0),
    /** One sentence on why the company fits the theme. */
    rationale: text("rationale"),
    /** Cited source for a biographical / demographic claim; never inferred. */
    evidence: json("evidence").$type<ConstituentEvidence>(),
  },
  (table) => [
    primaryKey({ columns: [table.versionId, table.securityId] }),
    index("index_constituents_security_idx").on(table.securityId),
    check(
      "index_constituents_weight_range",
      sql`${table.targetWeight} >= 0 and ${table.targetWeight} <= 1`,
    ),
    check("index_constituents_position_not_negative", sql`${table.position} >= 0`),
  ],
);

/** Cache of the computed daily series. Rebuilt whenever the spec or the prices change. */
export const indexValues = sqliteTable(
  "index_values",
  {
    indexId: text("index_id")
      .notNull()
      .references(() => indices.id, { onDelete: "cascade" }),
    date: text("date").$type<ISODate>().notNull(),
    /** Price-return level. */
    pr: real("pr").notNull(),
    /** Total-return level. */
    tr: real("tr").notNull(),
    /** `true` = dated before the index was published (hypothetical backtest). */
    isBacktest: boolean("is_backtest").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.indexId, table.date] }),
    isoDateShape("index_values_date_shape", table.date),
  ],
);

/**
 * One row of summary figures per index, so cards and rankings never have to load a series.
 * Returns are total-return fractions unless named otherwise; `null` = not enough history.
 */
export const indexStats = sqliteTable(
  "index_stats",
  {
    indexId: text("index_id")
      .primaryKey()
      .references(() => indices.id, { onDelete: "cascade" }),
    /**
     * Date of the last computed value. When no value could be computed (`effectiveStart` is
     * `null`) it is the latest trading date that was checked, so the cache still knows it is current.
     */
    asOf: text("as_of").$type<ISODate>().notNull(),
    /** Total-return level on `asOf`. */
    value: real("value").notNull(),
    change1d: real("change_1d"),
    ret1w: real("ret_1w"),
    ret1m: real("ret_1m"),
    ret3m: real("ret_3m"),
    ret6m: real("ret_6m"),
    retYtd: real("ret_ytd"),
    ret1y: real("ret_1y"),
    ret5y: real("ret_5y"),
    retAll: real("ret_all"),
    /** Price-return since the effective start. */
    prRetAll: real("pr_ret_all"),
    /** Total return since `publishedAt`; `null` while there is no live history. */
    liveReturn: real("live_return"),
    /** Annualised volatility of daily total returns. */
    volatility: real("volatility"),
    /** Largest peak-to-trough decline, as a negative fraction. */
    maxDrawdown: real("max_drawdown"),
    /**
     * First date with a value; may be later than `indices.startDate`. `null` = no value could be
     * computed: the index has no track record and the figures of this row must not be shown.
     */
    effectiveStart: text("effective_start").$type<ISODate>(),
    constituentsCount: integer("constituents_count").notNull().default(0),
    sectorWeights: json("sector_weights")
      .$type<ExposureSlice[]>()
      .notNull()
      .default(jsonDefault([])),
    countryWeights: json("country_weights")
      .$type<ExposureSlice[]>()
      .notNull()
      .default(jsonDefault([])),
    /** About 40 evenly spaced total-return levels for card sparklines. */
    sparkline: json("sparkline").$type<number[]>().notNull().default(jsonDefault([])),
    /**
     * Drifted weights (fractions, total-return basis) on `asOf`, keyed by security id, of the
     * composition that was in force on that date. When the current version has not taken effect
     * yet these belong to the previous version.
     */
    currentWeights: json("current_weights")
      .$type<Record<string, number>>()
      .notNull()
      .default(jsonDefault({})),
    /** Data problems the calculation worked around (late entrants, a clamped start, …). */
    warnings: json("warnings").$type<EngineWarning[]>().notNull().default(jsonDefault([])),
    /** The calculation's audit log: inception, rebalances, reconstitutions and late entries. */
    events: json("events").$type<IndexEventRecord[]>().notNull().default(jsonDefault([])),
    /** Name of the provider the figures were computed from. */
    dataSource: text("data_source").notNull(),
    /** `true` = computed from demo data; every surface showing these figures must say so. */
    isDemo: boolean("is_demo").notNull(),
    computedAt: timestamp("computed_at").notNull(),
    /** Hash of the inputs (spec + data version); a mismatch means the cache is stale. */
    specHash: text("spec_hash").notNull(),
  },
  (table) => [
    index("index_stats_change_1d_idx").on(table.change1d),
    index("index_stats_ret_1w_idx").on(table.ret1w),
    index("index_stats_ret_1m_idx").on(table.ret1m),
    index("index_stats_ret_3m_idx").on(table.ret3m),
    index("index_stats_ret_6m_idx").on(table.ret6m),
    index("index_stats_ret_ytd_idx").on(table.retYtd),
    index("index_stats_ret_1y_idx").on(table.ret1y),
    index("index_stats_ret_5y_idx").on(table.ret5y),
    index("index_stats_ret_all_idx").on(table.retAll),
    index("index_stats_constituents_count_idx").on(table.constituentsCount),
    isoDateShape("index_stats_as_of_shape", table.asOf),
    check("index_stats_constituents_count_not_negative", sql`${table.constituentsCount} >= 0`),
  ],
);
