/**
 * Reference and market data: exchanges, companies, securities, benchmarks and the caches for
 * remote-provider prices, FX rates and fundamentals.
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
} from "drizzle-orm/sqlite-core";

import { allOf } from "../../domain/exhaustive";
import { SECTORS } from "../../domain/sectors";
import type { ISODate } from "../../engine/types";
import type { SecurityType, SizeTier } from "../../market/types";
import { boolean, id, isoDateShape, json, jsonDefault, notBlank, oneOf } from "./columns";

export const SECURITY_TYPES = allOf<SecurityType>()(["common", "etf"]);
export const SIZE_TIERS = allOf<SizeTier>()(["mega", "large", "mid", "small"]);

export const exchanges = sqliteTable("exchanges", {
  /** ISO 10383 market identifier code, e.g. `XNYS`. */
  mic: text("mic").primaryKey(),
  /** Short display code, e.g. `NYSE`. */
  code: text("code").notNull(),
  name: text("name").notNull(),
  /** ISO-2. */
  country: text("country").notNull(),
  /** ISO 4217 trading currency. */
  currency: text("currency").notNull(),
  /** IANA timezone of the trading session. */
  timezone: text("timezone").notNull(),
});

export const companies = sqliteTable(
  "companies",
  {
    id: id(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    /** One factual sentence. */
    description: text("description").notNull().default(""),
    sector: text("sector", { enum: SECTORS }).notNull(),
    industry: text("industry").notNull().default(""),
    /** ISO-2 headquarters country. */
    country: text("country").notNull(),
    foundedYear: integer("founded_year"),
    logoUrl: text("logo_url"),
    /** Former names, brands and common spellings; matched by search. */
    aliases: json("aliases").$type<string[]>().notNull().default(jsonDefault([])),
  },
  (table) => [
    uniqueIndex("companies_slug_unique").on(table.slug),
    index("companies_name_idx").on(table.name),
    index("companies_sector_idx").on(table.sector),
    index("companies_country_idx").on(table.country),
    notBlank("companies_name_not_blank", table.name),
    oneOf("companies_sector_valid", table.sector, SECTORS),
  ],
);

export const securities = sqliteTable(
  "securities",
  {
    id: id(),
    companyId: text("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    /** Ticker as shown on its exchange (`PETR4`, `7203`, `VOLV B`). */
    ticker: text("ticker").notNull(),
    mic: text("mic")
      .notNull()
      .references(() => exchanges.mic, { onDelete: "restrict" }),
    /** Canonical, URL-safe `TICKER.MIC`; build it with `toSymbol()`. */
    symbol: text("symbol").notNull(),
    /** ISO 4217 trading currency. */
    currency: text("currency").notNull(),
    type: text("type", { enum: SECURITY_TYPES }).notNull().default("common"),
    sizeTier: text("size_tier", { enum: SIZE_TIERS }).notNull(),
    /** First trading day, when known and recent; no prices exist before it. */
    listedSince: text("listed_since").$type<ISODate>(),
    /** `false` = delisted or withdrawn: kept for existing indices, hidden from stock search. */
    isActive: boolean("is_active").notNull().default(true),
  },
  (table) => [
    uniqueIndex("securities_symbol_unique").on(table.symbol),
    uniqueIndex("securities_ticker_mic_unique").on(table.ticker, table.mic),
    index("securities_company_id_idx").on(table.companyId),
    index("securities_mic_idx").on(table.mic),
    index("securities_type_idx").on(table.type, table.isActive),
    notBlank("securities_ticker_not_blank", table.ticker),
    oneOf("securities_type_valid", table.type, SECURITY_TYPES),
    oneOf("securities_size_tier_valid", table.sizeTier, SIZE_TIERS),
  ],
);

export const benchmarks = sqliteTable(
  "benchmarks",
  {
    /** Slug, e.g. `sp500`. */
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    shortName: text("short_name").notNull(),
    description: text("description").notNull().default(""),
    /** Free-text coverage label, e.g. "United States", "Global". */
    region: text("region").notNull().default(""),
    /** The ETF whose prices stand in for the index ("tracked via … (ETF proxy)"). */
    securityId: text("security_id")
      .notNull()
      .references(() => securities.id, { onDelete: "restrict" }),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [
    index("benchmarks_security_id_idx").on(table.securityId),
    index("benchmarks_sort_order_idx").on(table.sortOrder),
  ],
);

/**
 * Cache of daily bars fetched from a *remote* provider. The demo provider computes its series in
 * memory and never writes here.
 */
export const dailyBars = sqliteTable(
  "daily_bars",
  {
    securityId: text("security_id")
      .notNull()
      .references(() => securities.id, { onDelete: "cascade" }),
    date: text("date").$type<ISODate>().notNull(),
    /** Split-adjusted close, in the security's trading currency. */
    close: real("close").notNull(),
    /** Split- and dividend-adjusted close. */
    adjClose: real("adj_close").notNull(),
    volume: real("volume"),
    /** Provider id the bar came from. */
    source: text("source").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.securityId, table.date] }),
    index("daily_bars_date_idx").on(table.date),
    isoDateShape("daily_bars_date_shape", table.date),
    check("daily_bars_prices_positive", sql`${table.close} > 0 and ${table.adjClose} > 0`),
  ],
);

/** Cache of daily FX rates: units of `quote` per 1 unit of `base`. */
export const fxRates = sqliteTable(
  "fx_rates",
  {
    base: text("base").notNull(),
    quote: text("quote").notNull(),
    date: text("date").$type<ISODate>().notNull(),
    rate: real("rate").notNull(),
    source: text("source").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.base, table.quote, table.date] }),
    isoDateShape("fx_rates_date_shape", table.date),
    check("fx_rates_rate_positive", sql`${table.rate} > 0`),
  ],
);

export const securityFundamentals = sqliteTable("security_fundamentals", {
  securityId: text("security_id")
    .primaryKey()
    .references(() => securities.id, { onDelete: "cascade" }),
  sharesOutstanding: real("shares_outstanding"),
  marketCap: real("market_cap"),
  /** Currency of `marketCap`. */
  currency: text("currency").notNull(),
  asOf: text("as_of").$type<ISODate>().notNull(),
  source: text("source").notNull(),
});
