/**
 * The plain-English methodology of an index, generated from the same parameters and constants
 * the calculation uses, so the description can never disagree with the maths.
 *
 * The wording is descriptive only. It states what the index is — a user-created thematic basket,
 * not a regulated benchmark or an investable product — and contains no investment advice.
 */

import { formatLongDate } from "./dates";
import { DEFAULT_STALE_AFTER_DAYS } from "./series";
import { MIN_VOLATILITY_OBSERVATIONS, TRADING_DAYS_PER_YEAR } from "./stats";
import { formatNumber, formatPercent, joinList, plural } from "./text";
import type {
  EngineWarning,
  ISODate,
  RebalanceFrequency,
  ReturnType,
  WeightingMethod,
} from "./types";

export type MethodologySectionId =
  | "overview"
  | "weighting"
  | "rebalancing"
  | "calculation"
  | "returns"
  | "currency"
  | "corporate_actions"
  | "late_entrants"
  | "backtest"
  | "limitations";

export interface MethodologySection {
  id: MethodologySectionId;
  title: string;
  /** Prose, one string per paragraph. */
  paragraphs: string[];
  /** The formulas behind the section, in plain text, where there are any. */
  formulas?: string[];
  /** Short list items (used for the limitations). */
  bullets?: string[];
}

export interface MethodologyDescription {
  /** One sentence, e.g. "Equal-weighted basket of 12 companies in USD, rebalanced quarterly." */
  summary: string;
  /** Always the same ten sections in the same order. */
  sections: MethodologySection[];
  /** What the index is and is not; show it wherever the methodology is shown. */
  disclaimer: string;
}

/** The parameters of an index, as they are passed to (and returned by) the calculation. */
export interface MethodologyInput {
  /** Index name; "This index" when omitted. */
  name?: string;
  baseValue: number;
  /** Index currency (ISO 4217). */
  currency: string;
  /** Requested start date. */
  startDate: ISODate;
  /** `IndexSeriesResult.effectiveStart`, when the series has been computed. */
  effectiveStart?: ISODate | null;
  method: WeightingMethod;
  rebalance: RebalanceFrequency;
  constituentCount: number;
  /** Trading currencies of the constituents (duplicates are fine). */
  constituentCurrencies?: readonly string[];
  /** Live inception (publish date); `null`/missing = not published, everything is a backtest. */
  liveFrom?: ISODate | null;
  /** Number of composition versions so far (1 = never changed). */
  versionCount?: number;
  /** Series shown by default. */
  defaultReturnType?: ReturnType;
  /** `false` when the data source has no dividend-adjusted prices (TR then equals PR). */
  adjustedPrices?: boolean;
  /** `true` when prices are synthetic demo data. */
  isDemoData?: boolean;
  /** Name of the price source, for the limitations. */
  dataSource?: string;
  /** `IndexSeriesResult.warnings`, so the text can cite what actually happened in this index. */
  warnings?: readonly EngineWarning[];
}

const DISCLAIMER =
  "This index is a user-created thematic basket of stocks, calculated for information and discussion. It is not a regulated benchmark, a fund or an investable product, and nothing shown here is investment advice.";

const METHOD_ADJECTIVE: Record<WeightingMethod, string> = {
  equal: "Equal-weighted",
  custom: "Custom-weighted",
  market_cap: "Market-cap-weighted",
};

const REBALANCE_SUMMARY: Record<RebalanceFrequency, string> = {
  none: "never rebalanced",
  monthly: "rebalanced monthly",
  quarterly: "rebalanced quarterly",
  semiannual: "rebalanced twice a year",
  annual: "rebalanced once a year",
};

const REBALANCE_PERIOD: Record<Exclude<RebalanceFrequency, "none">, string> = {
  monthly: "each calendar month",
  quarterly: "each calendar quarter (March, June, September and December)",
  semiannual: "each half-year (June and December)",
  annual: "each calendar year",
};

function countWarnings(input: MethodologyInput, code: EngineWarning["code"]): number {
  const ids = new Set<string>();
  for (const warning of input.warnings ?? []) {
    if (warning.code === code && warning.securityId) ids.add(warning.securityId);
  }
  return ids.size;
}

function foreignCurrencies(input: MethodologyInput): string[] {
  const index = input.currency.trim().toUpperCase();
  const codes = new Set<string>();
  for (const code of input.constituentCurrencies ?? []) {
    const normalized = code.trim().toUpperCase();
    if (normalized !== "" && normalized !== index) codes.add(normalized);
  }
  return [...codes].sort();
}

function overview(input: MethodologyInput, base: string): MethodologySection {
  const name = input.name?.trim() || "This index";
  const paragraphs = [
    `${name} is a user-created thematic basket of ${plural(input.constituentCount, "publicly traded company", "publicly traded companies")}. Indexator turns the basket into an index: a single number that shows how the group has moved over time.`,
    "It is not a regulated benchmark, a fund or an investable product, and it is not investment advice. It exists to track and share an idea.",
  ];
  const start = input.effectiveStart ?? null;
  if (start === null) {
    paragraphs.push(
      `The index level is set to ${base} on the first trading day on or after ${formatLongDate(input.startDate)} for which a constituent has a price.`,
    );
  } else if (start === input.startDate) {
    paragraphs.push(`The index level is set to ${base} on ${formatLongDate(start)}.`);
  } else {
    paragraphs.push(
      `The index level is set to ${base} on ${formatLongDate(start)}, the first trading day on or after the chosen start date (${formatLongDate(input.startDate)}) for which a constituent has a price.`,
    );
  }
  return { id: "overview", title: "What this index is", paragraphs };
}

function weighting(input: MethodologyInput): MethodologySection {
  const { method, constituentCount: count } = input;
  const resets =
    input.rebalance === "none"
      ? "when the index starts"
      : "when the index starts and at every rebalance";
  if (method === "equal") {
    const each = count > 0 ? ` (1 ÷ ${count} = ${formatPercent(1 / count)})` : "";
    return {
      id: "weighting",
      title: "Weighting",
      paragraphs: [
        `Equal weight: every company receives the same weight${each} ${resets}.`,
        "Between those dates the weights drift as prices move: companies that rise become a larger part of the index, companies that fall a smaller part.",
      ],
      formulas: ["weight_i = 1 ÷ number of constituents"],
    };
  }
  if (method === "custom") {
    return {
      id: "weighting",
      title: "Weighting",
      paragraphs: [
        `Custom weight: the creator of the index chose a target weight for each company, and the targets add up to 100%. The holdings are set to these targets ${resets}.`,
        "Between those dates the weights drift as prices move.",
      ],
      formulas: ["weight_i = target weight chosen by the creator, Σ weight_i = 100%"],
    };
  }
  const paragraphs = [
    `Market-cap weight: each company's weight is proportional to its market capitalisation, that is its shares outstanding multiplied by its closing price, converted into ${input.currency}. The weights are worked out from the prices on the day they are set: ${resets}.`,
    "The most recently reported share count is used for every date, including past dates, so historical market-cap weights are an approximation. A company whose share count is not available receives an equal share (1 ÷ number of constituents) and the remainder is divided by market capitalisation among the others.",
  ];
  const missing = countWarnings(input, "MISSING_SHARES");
  if (missing > 0) {
    paragraphs.push(
      `In this index ${plural(missing, "company has", "companies have")} no share count available and ${missing === 1 ? "is" : "are"} weighted that way.`,
    );
  }
  return {
    id: "weighting",
    title: "Weighting",
    paragraphs,
    formulas: ["weight_i = (shares_i × price_i) ÷ Σ (shares_j × price_j)"],
  };
}

function rebalancing(input: MethodologyInput): MethodologySection {
  const paragraphs: string[] = [];
  if (input.rebalance === "none") {
    paragraphs.push(
      "The index is never rebalanced. Weights are set once, when the index starts, and then drift with prices for as long as the composition stays the same.",
    );
  } else {
    paragraphs.push(
      `The index is rebalanced at the close of the last trading day of ${REBALANCE_PERIOD[input.rebalance]}: the holdings are reset to their target weights using that day's closing prices. A rebalance does not change the index level on the day it happens.`,
      "The most recent trading day is treated as a period end only once a later trading day in the next period confirms it.",
    );
  }
  paragraphs.push(
    "If the creator changes the companies, the weights or these rules, the change becomes a new version of the index. It takes effect at the close of the first trading day on or after its effective date: companies that leave are removed at that day's closing price, the index continues from the same level, and values already published are never recalculated with the new rules. If none of the companies in a new version has a price yet, the previous version stays in force until one does.",
  );
  const versions = input.versionCount ?? 1;
  paragraphs.push(
    versions > 1
      ? `This index has had ${versions} versions; each change is listed in its event log.`
      : "This index has had one version so far.",
  );
  return { id: "rebalancing", title: "Rebalancing and changes", paragraphs };
}

function calculation(base: string): MethodologySection {
  return {
    id: "calculation",
    title: "How the index is calculated",
    paragraphs: [
      `The index is calculated as a hypothetical portfolio. On the start date the level is ${base} and it is divided among the companies according to their weights, which fixes how many units of each company the portfolio holds. On every later trading day the level is the value of those units at that day's closing prices.`,
      "The units only change at a rebalance, when a company joins, or when the composition changes; on those days they are recalculated from the same formula using the level and prices of that day.",
      "A trading day is any day on which at least one current constituent has a closing price. When a company's market is closed on a day others trade (different holiday calendars), its most recent closing price is used. Only end-of-day prices are used, and values are not rounded before they are stored.",
    ],
    formulas: [
      "units_i = index level × weight_i ÷ price_i (on the start date and at every rebalance or change)",
      "index level_t = Σ units_i × price_i,t (on every other trading day)",
    ],
  };
}

function returns(input: MethodologyInput, base: string): MethodologySection {
  const paragraphs = [
    `Two versions of the index are calculated side by side, both starting at ${base}.`,
    "Price return (PR) uses closing prices adjusted for share splits only. It shows price changes and leaves dividends out.",
    "Total return (TR) uses closing prices adjusted for share splits and dividends, which is equivalent to putting each dividend back into the company that paid it on the ex-dividend date. No tax is deducted from dividends.",
  ];
  if (input.adjustedPrices === false) {
    paragraphs.push(
      "The current data source does not provide dividend-adjusted prices, so for now the total return series is identical to the price return series.",
    );
  }
  if (input.defaultReturnType) {
    paragraphs.push(
      `Figures for this index show ${input.defaultReturnType === "total" ? "total return" : "price return"} unless labelled otherwise.`,
    );
  }
  return { id: "returns", title: "Price return and total return", paragraphs };
}

function currency(input: MethodologyInput): MethodologySection {
  const foreign = foreignCurrencies(input);
  const paragraphs = [`The index is expressed in ${input.currency}.`];
  if (input.constituentCurrencies !== undefined && foreign.length === 0) {
    paragraphs.push(
      `Every constituent trades in ${input.currency}, so no currency conversion is applied.`,
    );
  } else {
    const which = foreign.length > 0 ? ` (here: ${joinList(foreign)})` : "";
    paragraphs.push(
      `Prices of companies that trade in another currency${which} are converted into ${input.currency} every day at that day's exchange rate; when no rate is published for a day, the most recent earlier rate is used. The index therefore reflects exchange-rate moves as well as share-price moves. No currency hedging is applied.`,
      "A company whose currency cannot be converted because no exchange rates are available is left out, and its weight is spread proportionally over the other companies.",
    );
  }
  const missing = countWarnings(input, "MISSING_FX");
  if (missing > 0) {
    paragraphs.push(
      `In this index ${plural(missing, "company is", "companies are")} currently left out for that reason.`,
    );
  }
  const section: MethodologySection = {
    id: "currency",
    title: "Currency and exchange rates",
    paragraphs,
  };
  if (foreign.length > 0 || input.constituentCurrencies === undefined) {
    section.formulas = [
      `price_i in ${input.currency} = local closing price_i × exchange rate into ${input.currency}`,
    ];
  }
  return section;
}

function corporateActions(input: MethodologyInput): MethodologySection {
  const paragraphs = [
    "Share splits and dividends are handled through the adjusted prices supplied by the data provider: a split never moves the index, and dividends are included in total return and excluded from price return.",
    "Other corporate events, such as spin-offs, mergers and rights issues, are reflected only as far as the provider's adjusted prices capture them. The index does not model them separately.",
    `When a company stops trading (for example after a takeover or a delisting), its last available price is carried forward and it stays in the index at that value until the creator removes it. The index is flagged once a constituent has had no new price for more than ${DEFAULT_STALE_AFTER_DAYS} days.`,
  ];
  const stale = countWarnings(input, "STALE_PRICE");
  if (stale > 0) {
    paragraphs.push(
      `In this index ${plural(stale, "constituent is", "constituents are")} currently valued at a carried-forward price.`,
    );
  }
  return { id: "corporate_actions", title: "Corporate actions", paragraphs };
}

function lateEntrants(input: MethodologyInput): MethodologySection {
  const paragraphs = [
    "A company that has no price yet when the index starts or when it is added (for example because it listed later) is never given an estimated or back-filled price.",
    input.rebalance === "none"
      ? "It joins the index on the first trading day it has a price: it receives its target weight, and the existing holdings are scaled down proportionally to make room."
      : "It joins the index at the first scheduled rebalance on or after its first trading day.",
    "Until it joins, its weight is spread proportionally over the companies that do have prices. Every such case is recorded in the index's event log.",
  ];
  if (input.warnings !== undefined) {
    const late = countWarnings(input, "LATE_ENTRY");
    const noData = countWarnings(input, "NO_DATA");
    paragraphs.push(
      late > 0
        ? `In this index this applies to ${plural(late, "company", "companies")}.`
        : "In this index every company had a price when it was added.",
    );
    if (noData > 0) {
      paragraphs.push(
        `${plural(noData, "company has", "companies have")} no price data at all and ${noData === 1 ? "is" : "are"} not part of the calculation.`,
      );
    }
  }
  return { id: "late_entrants", title: "Companies that list later", paragraphs };
}

function backtest(input: MethodologyInput): MethodologySection {
  const live = input.liveFrom ?? null;
  const hindsight =
    "A backtest applies today's composition and rules to past prices. It is hypothetical: the companies were chosen with knowledge of what happened since, nobody tracked the index at the time, and it says nothing reliable about the future.";
  if (live === null) {
    return {
      id: "backtest",
      title: "Backtest and live tracking",
      paragraphs: [
        "This index has not been published, so every value shown is a hypothetical backtest and there is no live track record yet.",
        hindsight,
      ],
    };
  }
  return {
    id: "backtest",
    title: "Backtest and live tracking",
    paragraphs: [
      `This index was published on ${formatLongDate(live)}. Values dated before that day are a hypothetical backtest; values from that day onwards are live tracking, calculated as each day's prices became available and never revised when the composition changes later.`,
      hindsight,
      "The live return is measured from the closing level on the publication day (or the last trading day before it, when the index was published on a day markets were closed).",
    ],
  };
}

function limitations(input: MethodologyInput): MethodologySection {
  const bullets = [
    "No costs are included: no trading costs, fees, bid-ask spreads, taxes or dividend withholding. A real portfolio following the same rules would have performed differently.",
    "The calculation assumes fractional holdings and that every change happens exactly at the closing price.",
    "Prices are end-of-day and may be delayed; the index is not updated during the trading day.",
    `Period returns compare the latest value with the last value on or before the look-back date and are shown as "—" when the history is shorter than the period. Annualised return is shown only with at least one year of history. Volatility is the standard deviation of daily log returns × √${TRADING_DAYS_PER_YEAR}, shown only with at least ${MIN_VOLATILITY_OBSERVATIONS} daily returns.`,
    "Displayed weights are rounded to two decimals with the largest-remainder method so that they always add up to exactly 100.00%; the calculation itself uses unrounded weights.",
  ];
  if (input.method === "market_cap") {
    bullets.push(
      "Market-cap weights use the latest share count for all dates and do not adjust for free float.",
    );
  }
  if (input.isDemoData === true) {
    bullets.unshift(
      "The prices behind this index are synthetic demo data. Every level, return and chart is illustrative and does not represent real market performance.",
    );
  }
  if (input.dataSource) bullets.push(`Price data: ${input.dataSource}.`);
  return {
    id: "limitations",
    title: "Limitations",
    paragraphs: [DISCLAIMER],
    bullets,
  };
}

/**
 * Describes how an index is calculated, in plain English, from its actual parameters: what it is,
 * weighting, rebalancing, the calculation, return types, currency and FX, corporate actions, late
 * entrants, backtest vs live, and limitations (always these ten sections, in this order).
 *
 * Pass `warnings` and `effectiveStart` from `computeIndexSeries` to have the text cite what really
 * happened in this index (late entrants, missing share counts, carried-forward prices).
 */
export function describeMethodology(input: MethodologyInput): MethodologyDescription {
  const base = formatNumber(input.baseValue);
  const count = input.constituentCount;
  const summary = `${METHOD_ADJECTIVE[input.method]} basket of ${plural(count, "company", "companies")} in ${input.currency}, ${REBALANCE_SUMMARY[input.rebalance]}, starting at ${base}.`;
  return {
    summary,
    sections: [
      overview(input, base),
      weighting(input),
      rebalancing(input),
      calculation(base),
      returns(input, base),
      currency(input),
      corporateActions(input),
      lateEntrants(input),
      backtest(input),
      limitations(input),
    ],
    disclaimer: DISCLAIMER,
  };
}
