import { DEFAULT_PERIOD, isPeriodKey } from "@/lib/domain/methodology";
import type { PeriodKey, ReturnType } from "@/lib/engine/types";

/** At most this many indices side by side (the chart stays readable, the tables fit a laptop). */
export const MAX_COMPARE = 4;
export const MIN_COMPARE = 2;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type Params = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export interface CompareParams {
  /** Distinct, well-formed slugs in the order given, at most `MAX_COMPARE`. */
  slugs: string[];
  period: PeriodKey;
  returnType: ReturnType;
}

/**
 * Reads `?i=a,b,c&period=1Y&return=price`. Repeated `i` params are joined; malformed slugs,
 * duplicates and anything past the fourth are dropped; unknown periods / return types fall back.
 */
export function parseCompareParams(params: Params): CompareParams {
  const raw = params.i;
  const list = (Array.isArray(raw) ? raw : raw ? [raw] : [])
    .flatMap((value) => value.split(","))
    .map((slug) => slug.trim().toLowerCase())
    .filter((slug) => slug.length > 0 && slug.length <= 80 && SLUG.test(slug));
  const slugs = [...new Set(list)].slice(0, MAX_COMPARE);
  const period = first(params.period);
  const returnType = first(params.return) === "price" ? "price" : "total";
  return { slugs, period: isPeriodKey(period) ? period : DEFAULT_PERIOD, returnType };
}

/** The address of a comparison; defaults are left out so links stay short. */
export function compareHref(
  slugs: readonly string[],
  options: { period?: PeriodKey; returnType?: ReturnType } = {},
): string {
  const parts: string[] = [];
  if (slugs.length) parts.push(`i=${slugs.map(encodeURIComponent).join(",")}`);
  if (options.period && options.period !== DEFAULT_PERIOD) parts.push(`period=${options.period}`);
  if (options.returnType === "price") parts.push("return=price");
  return parts.length ? `/compare?${parts.join("&")}` : "/compare";
}

export interface ExposureColumn {
  slug: string;
  slices: readonly { key: string; label: string; weight: number }[];
}

export interface ExposureRow {
  key: string;
  label: string;
  /** One weight per column, in column order; 0 where the index has none. */
  weights: number[];
}

/** Lines up several breakdowns by key, largest average weight first. */
export function alignExposures(columns: readonly ExposureColumn[]): ExposureRow[] {
  const rows = new Map<string, ExposureRow>();
  columns.forEach((column, i) => {
    for (const slice of column.slices) {
      const row = rows.get(slice.key) ?? {
        key: slice.key,
        label: slice.label,
        weights: columns.map(() => 0),
      };
      row.weights[i] += slice.weight;
      rows.set(slice.key, row);
    }
  });
  const total = (row: ExposureRow) => row.weights.reduce((sum, weight) => sum + weight, 0);
  return [...rows.values()].sort((a, b) => total(b) - total(a) || a.label.localeCompare(b.label));
}

export interface HoldingRef {
  securityId: string;
  symbol: string;
  name: string;
  weight: number;
}

export interface SharedHolding {
  securityId: string;
  symbol: string;
  name: string;
  weightA: number;
  weightB: number;
}

/** Companies held by both indices, with each side's weight, largest common weight first. */
export function sharedHoldings(
  a: readonly HoldingRef[],
  b: readonly HoldingRef[],
): SharedHolding[] {
  const theirs = new Map(b.map((holding) => [holding.securityId, holding]));
  return a
    .flatMap((mine) => {
      const other = theirs.get(mine.securityId);
      return other
        ? [
            {
              securityId: mine.securityId,
              symbol: mine.symbol,
              name: mine.name,
              weightA: mine.weight,
              weightB: other.weight,
            },
          ]
        : [];
    })
    .sort(
      (x, y) =>
        Math.min(y.weightA, y.weightB) - Math.min(x.weightA, x.weightB) ||
        x.name.localeCompare(y.name),
    );
}
