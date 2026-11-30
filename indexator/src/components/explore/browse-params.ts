/**
 * The URL state of the browse pages (`/explore/all`, `/explore/<category>`): the filters and sort of
 * `listIndexCards`, serialised to and from search params. Pure and client-safe; the server parses
 * the same params with `parseIndexListParams`, so a link built here always means the same list.
 */
import type { PeriodKey } from "@/lib/engine";
import { categoryName } from "@/lib/domain/categories";
import { countryName } from "@/lib/domain/countries";
import { exchangeCode } from "@/lib/domain/exchanges";
import { DEFAULT_PERIOD, PERIOD_LABELS } from "@/lib/domain/methodology";
import type { IndexListQuery, IndexListSort } from "@/lib/indices/types";

export const BROWSE_PATH = "/explore/all";

/** Cards per page of a browse list (first page and every "Load more"). */
export const BROWSE_PAGE_SIZE = 24;

/** The sorts people can pick (relevance only applies to a text query). */
export const BROWSE_SORTS = [
  { value: "trending", label: "Trending" },
  { value: "mostFollowed", label: "Most followed" },
  { value: "recent", label: "Newest" },
  { value: "performance", label: "Best performing" },
] as const satisfies readonly { value: IndexListSort; label: string }[];

export type BrowseSort = (typeof BROWSE_SORTS)[number]["value"];

/** The periods offered for returns and the performance sort. */
export const BROWSE_PERIODS = [
  "1D",
  "1W",
  "1M",
  "3M",
  "YTD",
  "1Y",
  "ALL",
] as const satisfies readonly PeriodKey[];

/** The default period of the Explore "Top performing" ranking (no `?period=` in the URL). */
export const DEFAULT_RANKING_PERIOD: PeriodKey = "1Y";

export const PERIOD_OPTIONS = BROWSE_PERIODS.map((period) => ({
  value: period,
  label: PERIOD_LABELS[period].short,
  ariaLabel: PERIOD_LABELS[period].long,
}));

/** Constituent-count buckets of the filter; any other min / max from a URL still works. */
export const CONSTITUENT_RANGES = [
  { id: "small", label: "Up to 10", min: undefined, max: 10 },
  { id: "medium", label: "11 to 25", min: 11, max: 25 },
  { id: "large", label: "26 or more", min: 26, max: undefined },
] as const;

export type ConstituentRangeId = (typeof CONSTITUENT_RANGES)[number]["id"];

/** "Created within" choices, in days. */
export const CREATED_WITHIN = [7, 30, 90] as const;

type ListKey = "category" | "country" | "market" | "sector" | "industry";

const LIST_KEYS: readonly ListKey[] = ["category", "country", "market", "sector", "industry"];

export function valuesOf(query: IndexListQuery, key: ListKey): string[] {
  const value = query[key];
  if (value === undefined) return [];
  return typeof value === "string" ? [value] : [...value];
}

/** The sort shown as selected (the server's default is trending, or relevance with a query). */
export function sortOf(query: IndexListQuery): IndexListSort {
  return query.sort ?? (query.q?.trim() ? "relevance" : "trending");
}

export function periodOf(query: IndexListQuery): PeriodKey {
  return query.period ?? DEFAULT_PERIOD;
}

export function constituentRangeOf(query: IndexListQuery): ConstituentRangeId | undefined {
  return CONSTITUENT_RANGES.find(
    (range) => range.min === query.minConstituents && range.max === query.maxConstituents,
  )?.id;
}

/** Search params for a list query, in a stable order. The cursor is never part of the URL. */
export function toSearchParams(query: IndexListQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of LIST_KEYS) {
    const values = valuesOf(query, key);
    if (values.length) params.set(key, values.join(","));
  }
  if (query.minConstituents !== undefined) params.set("min", String(query.minConstituents));
  if (query.maxConstituents !== undefined) params.set("max", String(query.maxConstituents));
  if (query.createdWithinDays !== undefined) params.set("days", String(query.createdWithinDays));
  if (query.q?.trim()) params.set("q", query.q.trim());
  if (query.isEditorPick) params.set("picks", "1");
  if (query.isExample) params.set("examples", "1");
  if (query.sort) params.set("sort", query.sort);
  if (query.period) params.set("period", query.period);
  return params;
}

export function browseHref(query: IndexListQuery, path: string = BROWSE_PATH): string {
  const search = toSearchParams(query).toString();
  return search ? `${path}?${search}` : path;
}

/** Only the parts of a query that a browse URL carries (drops scope, limit, cursor, ids…). */
export function browseQuery(query: IndexListQuery): IndexListQuery {
  const next: IndexListQuery = {};
  for (const key of LIST_KEYS) {
    const values = valuesOf(query, key);
    if (values.length) next[key] = values;
  }
  if (query.minConstituents !== undefined) next.minConstituents = query.minConstituents;
  if (query.maxConstituents !== undefined) next.maxConstituents = query.maxConstituents;
  if (query.createdWithinDays !== undefined) next.createdWithinDays = query.createdWithinDays;
  if (query.q?.trim()) next.q = query.q.trim();
  if (query.isEditorPick) next.isEditorPick = true;
  if (query.isExample) next.isExample = true;
  if (query.sort) next.sort = query.sort;
  if (query.period) next.period = query.period;
  return next;
}

export interface ActiveFilter {
  /** Stable key for React and tests (`category:energy`, `constituents`, `days`). */
  id: string;
  label: string;
  /** The query without this filter. */
  without: IndexListQuery;
}

function constituentsLabel(min: number | undefined, max: number | undefined): string {
  if (min !== undefined && max !== undefined) {
    return min === max ? `${min} companies` : `${min} to ${max} companies`;
  }
  if (min !== undefined) return `${min} or more companies`;
  return `Up to ${max} companies`;
}

function labelFor(key: ListKey, value: string): string {
  switch (key) {
    case "category":
      return categoryName(value);
    case "country":
      return `Companies in ${countryName(value)}`;
    case "market":
      return `Listed on ${exchangeCode(value)}`;
    case "sector":
      return value;
    case "industry":
      return value;
  }
}

/**
 * The filters in force, one entry per removable chip, in a stable order. Sort and period are not
 * filters (they reorder, never narrow), so they are kept by every `without`.
 */
export function activeFilters(query: IndexListQuery): ActiveFilter[] {
  const base = browseQuery(query);
  const filters: ActiveFilter[] = [];
  for (const key of LIST_KEYS) {
    const values = valuesOf(base, key);
    for (const value of values) {
      const rest = values.filter((entry) => entry !== value);
      filters.push({
        id: `${key}:${value}`,
        label: labelFor(key, value),
        without: { ...base, [key]: rest.length ? rest : undefined },
      });
    }
  }
  if (base.minConstituents !== undefined || base.maxConstituents !== undefined) {
    filters.push({
      id: "constituents",
      label: constituentsLabel(base.minConstituents, base.maxConstituents),
      without: { ...base, minConstituents: undefined, maxConstituents: undefined },
    });
  }
  if (base.createdWithinDays !== undefined) {
    filters.push({
      id: "days",
      label: `Created in the last ${base.createdWithinDays} days`,
      without: { ...base, createdWithinDays: undefined },
    });
  }
  if (base.q) {
    filters.push({ id: "q", label: `Matching “${base.q}”`, without: { ...base, q: undefined } });
  }
  if (base.isEditorPick) {
    filters.push({
      id: "picks",
      label: "Editor's picks",
      without: { ...base, isEditorPick: undefined },
    });
  }
  if (base.isExample) {
    filters.push({ id: "examples", label: "Examples", without: { ...base, isExample: undefined } });
  }
  return filters.map((filter) => ({ ...filter, without: browseQuery(filter.without) }));
}

/** Every filter removed; the sort and period stay. */
export function clearFilters(query: IndexListQuery): IndexListQuery {
  const next: IndexListQuery = {};
  if (query.sort && query.sort !== "relevance") next.sort = query.sort;
  if (query.period) next.period = query.period;
  return next;
}
