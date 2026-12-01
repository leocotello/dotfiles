/**
 * Zod schemas of everything a user can send to the index services. Client-safe: the builder runs
 * the same schemas for instant feedback, the services run them again as the authoritative check.
 *
 * Always use the parsed output (it is trimmed, normalised and has its defaults filled in).
 */

import { z } from "zod";

import { isCategorySlug } from "../domain/categories";
import { DEFAULT_INDEX_COLOR } from "../domain/colors";
import { DEFAULT_INDEX_CURRENCY } from "../domain/currencies";
import { DEFAULT_INDEX_ICON } from "../domain/icons";
import {
  DEFAULT_PERIOD,
  DEFAULT_REBALANCE_FREQUENCY,
  DEFAULT_RETURN_TYPE,
  DEFAULT_WEIGHTING_METHOD,
  isPeriodKey,
  MAX_CONSTITUENTS,
  MIN_CONSTITUENTS,
  type PeriodKey,
} from "../domain/methodology";
import {
  benchmarkIdSchema,
  categorySlugSchema,
  eligibilitySchema,
  evidenceSchema,
  indexColorSchema,
  indexCurrencySchema,
  indexIconSchema,
  indexNameSchema,
  indexVisibilitySchema,
  isoDateSchema,
  LIMITS,
  rationaleSchema,
  rebalanceFrequencySchema,
  returnTypeSchema,
  slugSchema,
  tagsSchema,
  taglineSchema,
  targetWeightSchema,
  thesisSchema,
  weightingMethodSchema,
} from "../domain/validators";
import type { ISODate, WeightingMethod } from "../engine/types";
import { validateTargetWeights } from "../engine/weights";
import { isId } from "../utils/ids";

import type { FieldErrors, IndexListQuery, IndexListSort } from "./types";

/**
 * The limits of `domain/methodology` under the names this module's forms use. A published index
 * needs at least `MIN_CONSTITUENTS` companies; a draft may hold fewer while it is being built.
 */
export const MIN_PUBLISH_CONSTITUENTS = MIN_CONSTITUENTS;
export const MAX_INDEX_CONSTITUENTS = MAX_CONSTITUENTS;

/** No market data is kept before this date, so no backtest can start earlier. */
export const EARLIEST_START_DATE: ISODate = "2018-01-02";

/** Longest note a creator can attach to a composition change. */
export const VERSION_NOTE_MAX = 280;

export const DEFAULT_CARD_LIMIT = 24;
export const MAX_CARD_LIMIT = 60;

/** How many indices `compareIndices` accepts. */
export const MAX_COMPARED_INDICES = 5;

const idSchema = z.string().refine(isId, { error: "Unknown id." });

export const constituentInputSchema = z.object({
  securityId: idSchema,
  /** Fraction (0.125 = 12.5%). Required for custom weighting; recomputed for the other methods. */
  targetWeight: targetWeightSchema.nullish(),
  rationale: rationaleSchema.nullish(),
  evidence: evidenceSchema.nullish(),
});

export type ConstituentInput = z.infer<typeof constituentInputSchema>;

const constituentsSchema = z
  .array(constituentInputSchema)
  .max(MAX_INDEX_CONSTITUENTS, `An index can hold at most ${MAX_INDEX_CONSTITUENTS} companies.`);

const startDateSchema = isoDateSchema.refine((date) => date >= EARLIEST_START_DATE, {
  error: `The start date cannot be before ${EARLIEST_START_DATE}.`,
});

/**
 * The problem with a set of entered weights, or `null` when they are fine. Only custom weighting
 * has entered weights: they must all be above 0% and total 100%.
 */
export function weightsProblem(
  method: WeightingMethod,
  constituents: readonly Pick<ConstituentInput, "securityId" | "targetWeight">[],
): string | null {
  if (method !== "custom" || constituents.length === 0) return null;
  const issues = validateTargetWeights(
    constituents.map((item) => ({ id: item.securityId, targetWeight: item.targetWeight })),
    { minConstituents: 1, maxConstituents: MAX_INDEX_CONSTITUENTS },
  ).filter((issue) => issue.code !== "DUPLICATE");
  if (issues.length === 0) return null;
  const total = issues.find((issue) => issue.code === "SUM_NOT_ONE");
  if (total) return total.message;
  return issues.some((issue) => issue.code === "NOT_A_NUMBER")
    ? "Enter a weight for every company. Weights must total 100%."
    : "Every weight must be above 0%. Weights must total 100%.";
}

function checkComposition(
  value: { weightingMethod: WeightingMethod; constituents: ConstituentInput[] },
  ctx: z.RefinementCtx,
): void {
  const seen = new Set<string>();
  for (const item of value.constituents) {
    if (seen.has(item.securityId)) {
      ctx.addIssue({
        code: "custom",
        path: ["constituents"],
        message: "A company can only be added once.",
      });
      break;
    }
    seen.add(item.securityId);
  }
  const problem = weightsProblem(value.weightingMethod, value.constituents);
  if (problem) ctx.addIssue({ code: "custom", path: ["weights"], message: problem });
}

const metadataShape = {
  name: indexNameSchema,
  tagline: taglineSchema.default(""),
  thesis: thesisSchema.default(""),
  category: categorySlugSchema,
  tags: tagsSchema.default([]),
  icon: indexIconSchema.default(DEFAULT_INDEX_ICON),
  color: indexColorSchema.default(DEFAULT_INDEX_COLOR),
  benchmarkId: benchmarkIdSchema.nullish(),
  defaultReturnType: returnTypeSchema.default(DEFAULT_RETURN_TYPE),
  eligibility: eligibilitySchema.nullish(),
};

/**
 * `saveDraft`: omit `id` to create a draft, pass it to update one. `category: null` = not chosen
 * yet; such a draft can be saved but not published.
 */
export const indexDraftSchema = z
  .object({
    id: idSchema.optional(),
    ...metadataShape,
    category: categorySlugSchema.nullable(),
    constituents: constituentsSchema.default([]),
    weightingMethod: weightingMethodSchema.default(DEFAULT_WEIGHTING_METHOD),
    rebalanceFrequency: rebalanceFrequencySchema.default(DEFAULT_REBALANCE_FREQUENCY),
    startDate: startDateSchema,
    currency: indexCurrencySchema.default(DEFAULT_INDEX_CURRENCY),
  })
  .superRefine(checkComposition);

export type IndexDraftInput = z.input<typeof indexDraftSchema>;
export type IndexDraft = z.output<typeof indexDraftSchema>;

export const publishIndexSchema = z.object({
  id: idSchema,
  visibility: indexVisibilitySchema,
  /** The custom address `/i/<slug>`. Omit to keep the address the draft already has. */
  slug: slugSchema.optional(),
});

export type PublishIndexInput = z.input<typeof publishIndexSchema>;

/**
 * `updatePublishedIndex`. The start date and currency of a published index are fixed; when they
 * are sent they must match the stored values.
 */
export const indexUpdateSchema = z
  .object({
    id: idSchema,
    ...metadataShape,
    // The builder's state allows "not chosen" (drafts); a published index always has a category.
    category: categorySlugSchema.nullable().transform((value, ctx) => {
      if (value !== null) return value;
      ctx.issues.push({ code: "custom", message: "Choose a category.", input: value });
      return z.NEVER;
    }),
    constituents: constituentsSchema.min(
      MIN_PUBLISH_CONSTITUENTS,
      `A published index needs at least ${MIN_PUBLISH_CONSTITUENTS} companies.`,
    ),
    weightingMethod: weightingMethodSchema,
    rebalanceFrequency: rebalanceFrequencySchema,
    startDate: isoDateSchema.optional(),
    currency: indexCurrencySchema.optional(),
    /** What changed, shown in the version history when the composition or methodology changes. */
    note: z
      .string()
      .trim()
      .max(VERSION_NOTE_MAX, `Use at most ${VERSION_NOTE_MAX} characters.`)
      .nullish(),
  })
  .superRefine(checkComposition);

export type IndexUpdateInput = z.input<typeof indexUpdateSchema>;
export type IndexUpdate = z.output<typeof indexUpdateSchema>;

export const setVisibilitySchema = z.object({ id: idSchema, visibility: indexVisibilitySchema });
export type SetVisibilityInput = z.input<typeof setVisibilitySchema>;

export const indexIdSchema = z.object({ id: idSchema });

/** `previewIndex`: the calculation inputs of an unsaved index. */
export const indexPreviewSchema = z
  .object({
    name: z.string().trim().max(LIMITS.indexNameMax).optional(),
    constituents: constituentsSchema.default([]),
    weightingMethod: weightingMethodSchema.default(DEFAULT_WEIGHTING_METHOD),
    rebalanceFrequency: rebalanceFrequencySchema.default(DEFAULT_REBALANCE_FREQUENCY),
    startDate: startDateSchema,
    currency: indexCurrencySchema.default(DEFAULT_INDEX_CURRENCY),
    defaultReturnType: returnTypeSchema.default(DEFAULT_RETURN_TYPE),
  })
  .superRefine(checkComposition);

export type IndexPreviewInput = z.input<typeof indexPreviewSchema>;

export const slugAvailabilitySchema = z.object({
  slug: z.string().trim().toLowerCase().max(200),
  /** The index being published, so its own current address counts as available. */
  indexId: idSchema.optional(),
});

/** Zod issues grouped by the first path segment (`form` for issues about the whole input). */
export function fieldErrorsFrom(error: z.ZodError): FieldErrors {
  const result: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "form";
    const messages = (result[key] ??= []);
    if (!messages.includes(issue.message)) messages.push(issue.message);
  }
  return result;
}

/* ------------------------------- list query parsing ----------------------------- */

const LIST_SORTS: readonly IndexListSort[] = [
  "trending",
  "mostFollowed",
  "recent",
  "performance",
  "relevance",
];

type RawParam = string | string[] | undefined;

function listOf(value: RawParam): string[] {
  const values = Array.isArray(value) ? value : value === undefined ? [] : [value];
  return [
    ...new Set(
      values
        .flatMap((entry) => entry.split(","))
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  ];
}

function first(value: RawParam): string | undefined {
  return listOf(value)[0];
}

function wholeNumber(value: RawParam, min: number, max: number): number | undefined {
  const text = first(value);
  if (text === undefined || !/^\d{1,6}$/.test(text)) return undefined;
  const parsed = Number(text);
  return parsed >= min && parsed <= max ? parsed : undefined;
}

function flag(value: RawParam): true | undefined {
  const text = first(value);
  return text === "1" || text === "true" ? true : undefined;
}

/**
 * Turns URL search params into an `IndexListQuery`, dropping everything that is not valid
 * (unknown sort, malformed numbers, …) instead of failing, so a hand-edited URL still renders.
 *
 * Params: `category`, `country`, `market`, `sector`, `industry` (repeatable or comma-separated),
 * `min`, `max` (constituent count), `days` (created within), `q`, `picks=1`, `examples=1`,
 * `sort`, `period`, `cursor`.
 */
export function parseIndexListParams(params: Record<string, RawParam>): IndexListQuery {
  const query: IndexListQuery = {};
  const categories = listOf(params.category).filter(isCategorySlug);
  if (categories.length) query.category = categories;
  const countries = listOf(params.country).filter((code) => /^[A-Za-z]{2}$/.test(code));
  if (countries.length) query.country = countries.map((code) => code.toUpperCase());
  const markets = listOf(params.market).filter((mic) => /^[A-Za-z0-9]{4}$/.test(mic));
  if (markets.length) query.market = markets.map((mic) => mic.toUpperCase());
  const sectors = listOf(params.sector);
  if (sectors.length) query.sector = sectors;
  const industries = listOf(params.industry);
  if (industries.length) query.industry = industries;

  query.minConstituents = wholeNumber(params.min, 1, MAX_INDEX_CONSTITUENTS * 2);
  query.maxConstituents = wholeNumber(params.max, 1, MAX_INDEX_CONSTITUENTS * 2);
  query.createdWithinDays = wholeNumber(params.days, 1, 3650);
  const q = first(params.q)?.slice(0, 80);
  if (q) query.q = q;
  query.isEditorPick = flag(params.picks);
  query.isExample = flag(params.examples);

  const sort = first(params.sort);
  if (sort && (LIST_SORTS as readonly string[]).includes(sort)) query.sort = sort as IndexListSort;
  const period = first(params.period);
  if (isPeriodKey(period)) query.period = period;
  const cursor = first(params.cursor);
  if (cursor) query.cursor = cursor;

  for (const key of Object.keys(query) as (keyof IndexListQuery)[]) {
    if (query[key] === undefined) delete query[key];
  }
  return query;
}

/** The period a list shows when none was chosen. */
export const DEFAULT_CARD_PERIOD: PeriodKey = DEFAULT_PERIOD;
