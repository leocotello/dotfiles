/**
 * The builder's state, its reducer, step validation and the payloads it sends to the index
 * actions. Pure (no React, no IO) and unit-tested; the server loaders use it to build the initial
 * state and the client wizard runs it in a `useReducer`.
 */

import { getCategory, type CategorySlug } from "@/lib/domain/categories";
import { DEFAULT_INDEX_COLOR, type IndexColor } from "@/lib/domain/colors";
import { DEFAULT_INDEX_CURRENCY, type IndexCurrency } from "@/lib/domain/currencies";
import { DEFAULT_BENCHMARK_ID, isBenchmarkId, type BenchmarkId } from "@/lib/domain/benchmarks";
import { DEFAULT_INDEX_ICON, type IndexIconName } from "@/lib/domain/icons";
import {
  DEFAULT_REBALANCE_FREQUENCY,
  DEFAULT_RETURN_TYPE,
  DEFAULT_WEIGHTING_METHOD,
  MAX_CONSTITUENTS,
  MIN_CONSTITUENTS,
} from "@/lib/domain/methodology";
import {
  indexNameSchema,
  taglineSchema,
  thesisSchema,
  type ConstituentEvidence,
  type IndexEligibility,
} from "@/lib/domain/validators";
import type { ISODate, RebalanceFrequency, ReturnType, WeightingMethod } from "@/lib/engine/types";
import { apportion, roundWeightsToBps } from "@/lib/engine/weights";
import {
  EARLIEST_START_DATE,
  type IndexDraftInput,
  type IndexPreviewInput,
  type IndexUpdateInput,
} from "@/lib/indices/schemas";
import type { IndexAttribution, IndexEditData } from "@/lib/indices/types";
import { addYears, isISODate } from "@/lib/utils/dates";
import { formatDate } from "@/lib/utils/format";

import type { BuilderCompany } from "./types";
import {
  addEntry,
  distributeRemainder,
  equalBps,
  formatBps,
  isComplete,
  removeEntry,
  resetToEqual,
  setWeight,
  toggleLock,
  TOTAL_BPS,
  totalBps,
} from "./weights";

/* ------------------------------------- steps ------------------------------------ */

export const STEP_IDS = ["name", "companies", "weights", "rules", "preview"] as const;
export type StepId = (typeof STEP_IDS)[number];
export type BuilderMode = "create" | "edit";

export interface StepMeta {
  id: StepId;
  /** Short label for the progress indicator. */
  label: string;
  title: string;
  description: string;
}

const STEPS: Record<StepId, StepMeta> = {
  name: {
    id: "name",
    label: "Name",
    title: "Name your index",
    description: "Give your idea a name, a line of description and a cover.",
  },
  companies: {
    id: "companies",
    label: "Companies",
    title: "Add companies",
    description: `Search by name, ticker or exchange and add between ${MIN_CONSTITUENTS} and ${MAX_CONSTITUENTS}.`,
  },
  weights: {
    id: "weights",
    label: "Weights",
    title: "Set the weights",
    description: "Decide how much each company counts. Equal is the simplest place to start.",
  },
  rules: {
    id: "rules",
    label: "Rules",
    title: "Choose the rules",
    description: "The defaults suit most ideas. Change them only if you want to.",
  },
  preview: {
    id: "preview",
    label: "Preview",
    title: "Preview and publish",
    description: "Check how your index looks before you share it.",
  },
};

const EDIT_REVIEW: StepMeta = {
  id: "preview",
  label: "Review",
  title: "Review and save",
  description: "Check what will change before you save.",
};

export function stepMeta(step: StepId, mode: BuilderMode): StepMeta {
  return step === "preview" && mode === "edit" ? EDIT_REVIEW : STEPS[step];
}

export function parseStep(value: string | null | undefined): StepId | null {
  return (STEP_IDS as readonly string[]).includes(value ?? "") ? (value as StepId) : null;
}

/* ------------------------------------- state ------------------------------------ */

export interface BuilderConstituent {
  /** The security id (also `company.securityId`); the key the weight helpers work with. */
  id: string;
  company: BuilderCompany;
  /** Custom weight in basis points. Only meaningful while the method is `custom`. */
  bps: number;
  locked: boolean;
  /**
   * The stored fraction this weight was loaded with. Sent back untouched while no weight has been
   * edited, so saving other fields never looks like a re-weighting to the server.
   */
  exact: number | null;
  rationale: string;
  /** Cited evidence is carried through unchanged; the builder does not edit it. */
  evidence: ConstituentEvidence | null;
  /** Already held by the published index: it may stay even if it can no longer be added. */
  retained: boolean;
}

export interface BuilderState {
  mode: BuilderMode;
  /** Draft or index id; `null` until a new draft has been saved for the first time. */
  id: string | null;
  slug: string | null;
  name: string;
  tagline: string;
  thesis: string;
  /** `null` = not chosen yet (a brand-new index). */
  category: CategorySlug | null;
  icon: IndexIconName;
  color: IndexColor;
  /** `false` while the icon still follows the category. */
  iconChosen: boolean;
  tags: string[];
  eligibility: IndexEligibility | null;
  constituents: BuilderConstituent[];
  weightingMethod: WeightingMethod;
  rebalanceFrequency: RebalanceFrequency;
  startDate: ISODate;
  currency: IndexCurrency;
  benchmarkId: BenchmarkId | null;
  defaultReturnType: ReturnType;
  forkedFrom: IndexAttribution | null;
}

/** How far back a new index's backtest starts by default. */
export const DEFAULT_BACKTEST_YEARS = 3;

export function defaultStartDate(today: ISODate): ISODate {
  const start = addYears(today, -DEFAULT_BACKTEST_YEARS);
  return start < EARLIEST_START_DATE ? EARLIEST_START_DATE : start;
}

export function blankState(today: ISODate): BuilderState {
  return {
    mode: "create",
    id: null,
    slug: null,
    name: "",
    tagline: "",
    thesis: "",
    category: null,
    icon: DEFAULT_INDEX_ICON,
    color: DEFAULT_INDEX_COLOR,
    iconChosen: false,
    tags: [],
    eligibility: null,
    constituents: [],
    weightingMethod: DEFAULT_WEIGHTING_METHOD,
    rebalanceFrequency: DEFAULT_REBALANCE_FREQUENCY,
    startDate: defaultStartDate(today),
    currency: DEFAULT_INDEX_CURRENCY,
    benchmarkId: DEFAULT_BENCHMARK_ID,
    defaultReturnType: DEFAULT_RETURN_TYPE,
    forkedFrom: null,
  };
}

export function isSelectable(company: Pick<BuilderCompany, "type" | "isActive">): boolean {
  return company.type === "common" && company.isActive;
}

/** Why a company cannot be added, or `null` when it can. */
export function unselectableReason(
  company: Pick<BuilderCompany, "type" | "isActive">,
): string | null {
  if (company.type === "etf") return "ETFs cannot be added. An index holds companies.";
  if (!company.isActive) return "No longer listed, so it cannot be added.";
  return null;
}

/**
 * The wizard's state for a stored draft or published index. A draft drops members that can no
 * longer be selected (their names come back in `dropped`); a published index keeps them until
 * its owner removes them.
 */
export function stateFromEditData(
  data: IndexEditData,
  companies: readonly BuilderCompany[],
): { state: BuilderState; dropped: string[] } {
  const byId = new Map(companies.map((company) => [company.securityId, company]));
  const isDraft = data.status === "draft";
  const dropped: string[] = [];
  const members = data.constituents.filter((member) => {
    if (!isDraft || member.isSelectable) return true;
    dropped.push(member.name);
    return false;
  });
  const untouched = dropped.length === 0 && data.weightingMethod === "custom";
  const rounded =
    data.weightingMethod === "custom"
      ? roundWeightsToBps(
          Object.fromEntries(members.map((member) => [member.securityId, member.targetWeight])),
        )
      : {};

  const constituents = members.map((member): BuilderConstituent => {
    const company = byId.get(member.securityId) ?? {
      securityId: member.securityId,
      symbol: member.symbol,
      ticker: member.ticker,
      name: member.name,
      description: "",
      mic: member.mic,
      exchangeCode: member.exchangeCode,
      exchangeName: member.exchangeCode,
      sector: member.sector,
      industry: "",
      country: member.country,
      countryName: member.country,
      currency: member.currency,
      foundedYear: null,
      listedSince: null,
      type: "common" as const,
      isActive: member.isSelectable,
      marketCap: null,
    };
    return {
      id: member.securityId,
      company,
      bps: rounded[member.securityId] ?? 0,
      locked: false,
      exact: untouched ? member.targetWeight : null,
      rationale: member.rationale,
      evidence: member.evidence,
      retained: !isDraft,
    };
  });

  return {
    dropped,
    state: {
      mode: isDraft ? "create" : "edit",
      id: data.id,
      slug: data.slug,
      name: data.name,
      tagline: data.tagline,
      thesis: data.thesis,
      category: data.category,
      icon: data.icon,
      color: data.color,
      iconChosen: true,
      tags: data.tags,
      eligibility: data.eligibility,
      constituents,
      weightingMethod: data.weightingMethod,
      rebalanceFrequency: data.rebalanceFrequency,
      startDate: data.startDate,
      currency: data.currency,
      benchmarkId: isBenchmarkId(data.benchmarkId) ? data.benchmarkId : null,
      defaultReturnType: data.defaultReturnType,
      forkedFrom: data.forkedFrom,
    },
  };
}

/* ------------------------------------ reducer ----------------------------------- */

type PatchableField =
  | "name"
  | "tagline"
  | "thesis"
  | "color"
  | "rebalanceFrequency"
  | "startDate"
  | "currency"
  | "benchmarkId"
  | "defaultReturnType";

export type BuilderAction =
  | { type: "patch"; patch: Partial<Pick<BuilderState, PatchableField>> }
  | { type: "setCategory"; category: CategorySlug }
  | { type: "setIcon"; icon: IndexIconName }
  | { type: "addCompany"; company: BuilderCompany }
  | { type: "removeCompany"; securityId: string }
  | { type: "setRationale"; securityId: string; rationale: string }
  | { type: "setMethod"; method: WeightingMethod }
  | { type: "setWeight"; securityId: string; bps: number }
  | { type: "toggleLock"; securityId: string }
  | { type: "distributeRest" }
  | { type: "resetEqual" }
  | { type: "adopted"; id: string; slug: string };

/** Any edit of a weight means the stored fractions no longer describe the list. */
function edited(constituents: readonly BuilderConstituent[]): BuilderConstituent[] {
  return constituents.map((item) => (item.exact === null ? item : { ...item, exact: null }));
}

export function builderReducer(state: BuilderState, action: BuilderAction): BuilderState {
  switch (action.type) {
    case "patch":
      return { ...state, ...action.patch };
    case "setCategory": {
      const icon = state.iconChosen
        ? state.icon
        : (getCategory(action.category)?.icon ?? state.icon);
      return { ...state, category: action.category, icon };
    }
    case "setIcon":
      return { ...state, icon: action.icon, iconChosen: true };
    case "addCompany": {
      const { company } = action;
      if (
        !isSelectable(company) ||
        state.constituents.length >= MAX_CONSTITUENTS ||
        state.constituents.some((item) => item.id === company.securityId)
      ) {
        return state;
      }
      const base = {
        id: company.securityId,
        company,
        exact: null,
        rationale: "",
        evidence: null,
        retained: false,
      };
      const constituents =
        state.weightingMethod === "custom"
          ? addEntry(edited(state.constituents), base)
          : [...state.constituents, { ...base, bps: 0, locked: false }];
      return { ...state, constituents };
    }
    case "removeCompany": {
      if (!state.constituents.some((item) => item.id === action.securityId)) return state;
      const constituents =
        state.weightingMethod === "custom"
          ? removeEntry(edited(state.constituents), action.securityId)
          : state.constituents.filter((item) => item.id !== action.securityId);
      return { ...state, constituents };
    }
    case "setRationale":
      return {
        ...state,
        constituents: state.constituents.map((item) =>
          item.id === action.securityId ? { ...item, rationale: action.rationale } : item,
        ),
      };
    case "setMethod": {
      if (action.method === state.weightingMethod) return state;
      // Custom starts from the weights on screen unless a complete custom set is still stored.
      const constituents =
        action.method === "custom" && !isComplete(state.constituents)
          ? resetToEqual(edited(state.constituents))
          : state.constituents;
      return { ...state, weightingMethod: action.method, constituents };
    }
    case "setWeight":
      return {
        ...state,
        constituents: setWeight(edited(state.constituents), action.securityId, action.bps),
      };
    case "toggleLock":
      return { ...state, constituents: toggleLock(state.constituents, action.securityId) };
    case "distributeRest":
      return { ...state, constituents: distributeRemainder(edited(state.constituents)) };
    case "resetEqual":
      return { ...state, constituents: resetToEqual(edited(state.constituents)) };
    case "adopted":
      return { ...state, id: action.id, slug: action.slug };
  }
}

/* ---------------------------------- validation ---------------------------------- */

function firstIssue(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.success ? undefined : result.error?.issues[0]?.message;
}

/** The builder asks a little more than the server: names of 3+ characters, one-line descriptions. */
export const NAME_MIN = 3;
export const NAME_MAX = 60;
export const TAGLINE_MAX = 140;

export interface NameStepErrors {
  name?: string;
  tagline?: string;
  thesis?: string;
  category?: string;
}

/** Step 1, validated with the same schemas the server uses. */
export function nameStepErrors(state: BuilderState): NameStepErrors {
  const errors: NameStepErrors = {};
  const name = state.name.trim()
    ? firstIssue(indexNameSchema.safeParse(state.name))
    : "Give your index a name.";
  if (name) errors.name = name;
  else if (state.name.trim().length < NAME_MIN) {
    errors.name = `Use at least ${NAME_MIN} characters.`;
  }
  const tagline =
    state.tagline.trim().length > TAGLINE_MAX
      ? `Keep the description to ${TAGLINE_MAX} characters.`
      : firstIssue(taglineSchema.safeParse(state.tagline));
  if (tagline) errors.tagline = tagline;
  const thesis = firstIssue(thesisSchema.safeParse(state.thesis));
  if (thesis) errors.thesis = thesis;
  if (!state.category) errors.category = "Choose a category.";
  return errors;
}

export function companiesProblem(state: BuilderState): string | null {
  const count = state.constituents.length;
  if (count < MIN_CONSTITUENTS) {
    const missing = MIN_CONSTITUENTS - count;
    return count === 0
      ? `Add at least ${MIN_CONSTITUENTS} companies to continue.`
      : `Add ${missing} more ${missing === 1 ? "company" : "companies"} to continue.`;
  }
  if (count > MAX_CONSTITUENTS) return `An index can hold at most ${MAX_CONSTITUENTS} companies.`;
  const blocked = state.constituents.find((item) => !item.retained && !isSelectable(item.company));
  return blocked ? `${blocked.company.name} can no longer be added. Remove it to continue.` : null;
}

export function weightsProblem(state: BuilderState): string | null {
  if (state.weightingMethod !== "custom" || state.constituents.length === 0) return null;
  const total = totalBps(state.constituents);
  if (total !== TOTAL_BPS) {
    return `Weights add up to ${formatBps(total)}%. They need to total exactly 100.00%.`;
  }
  return state.constituents.some((item) => item.bps <= 0)
    ? "Every company needs a weight above 0%."
    : null;
}

export function startDateProblem(state: BuilderState, today: ISODate): string | null {
  // A published index keeps the start date it was published with.
  if (state.mode === "edit") return null;
  if (!isISODate(state.startDate)) return "Choose a start date.";
  if (state.startDate < EARLIEST_START_DATE) {
    return `The start date cannot be before ${formatDate(EARLIEST_START_DATE)}.`;
  }
  return state.startDate > today ? "The start date cannot be in the future." : null;
}

/** The first thing that keeps a step from being complete, or `null` when it is. */
export function stepProblem(state: BuilderState, step: StepId, today: ISODate): string | null {
  switch (step) {
    case "name": {
      const errors = nameStepErrors(state);
      return errors.name ?? errors.tagline ?? errors.thesis ?? errors.category ?? null;
    }
    case "companies":
      return companiesProblem(state);
    case "weights":
      return weightsProblem(state);
    case "rules":
      return startDateProblem(state, today);
    case "preview":
      return null;
  }
}

/** A step can be opened once every step before it is complete. */
export function canOpenStep(state: BuilderState, step: StepId, today: ISODate): boolean {
  return STEP_IDS.slice(0, STEP_IDS.indexOf(step)).every(
    (earlier) => stepProblem(state, earlier, today) === null,
  );
}

/** The step to show for a requested one: itself when reachable, else the first incomplete step. */
export function resolveStep(state: BuilderState, requested: StepId | null, today: ISODate): StepId {
  const wanted = requested ?? "name";
  if (canOpenStep(state, wanted, today)) return wanted;
  return STEP_IDS.find((step) => stepProblem(state, step, today) !== null) ?? "name";
}

export function nextStep(step: StepId): StepId | null {
  return STEP_IDS[STEP_IDS.indexOf(step) + 1] ?? null;
}

export function previousStep(step: StepId): StepId | null {
  return STEP_IDS[STEP_IDS.indexOf(step) - 1] ?? null;
}

/* ------------------------------------ payloads ---------------------------------- */

type ConstituentPayload = NonNullable<IndexDraftInput["constituents"]>[number];

function constituentPayload(item: BuilderConstituent, targetWeight?: number): ConstituentPayload {
  const rationale = item.rationale.trim();
  return {
    securityId: item.id,
    ...(targetWeight === undefined ? {} : { targetWeight }),
    ...(rationale ? { rationale } : {}),
    ...(item.evidence ? { evidence: item.evidence } : {}),
  };
}

/** Entered custom weights as fractions: the stored values while untouched, whole basis points otherwise. */
function enteredWeights(constituents: readonly BuilderConstituent[]): number[] {
  return constituents.every((item) => item.exact !== null)
    ? constituents.map((item) => item.exact as number)
    : constituents.map((item) => item.bps / TOTAL_BPS);
}

function metadataPayload(state: BuilderState) {
  return {
    name: state.name,
    tagline: state.tagline,
    thesis: state.thesis,
    // `null` until the user chooses one: a draft may be saved without it, publishing may not.
    category: state.category,
    tags: state.tags,
    icon: state.icon,
    color: state.color,
    benchmarkId: state.benchmarkId,
    defaultReturnType: state.defaultReturnType,
    eligibility: state.eligibility,
  };
}

/** Why a draft cannot be saved yet, or `null` when it can. A draft needs only a name. */
export function draftBlocker(state: BuilderState, today: ISODate): string | null {
  const errors = nameStepErrors(state);
  if (errors.name) {
    return state.name.trim() ? errors.name : "Add a name and your draft starts saving.";
  }
  if (errors.tagline) return "Shorten the description to keep saving.";
  if (errors.thesis) return "Shorten the thesis to keep saving.";
  if (state.constituents.some((item) => item.rationale.trim().length > RATIONALE_MAX)) {
    return "Shorten the company notes to keep saving.";
  }
  return startDateProblem(state, today) ? "Choose a valid start date to keep saving." : null;
}

/** Longest note a company can carry (the server's limit). */
export const RATIONALE_MAX = 400;

export interface DraftPayload {
  input: IndexDraftInput;
  /**
   * `true` when the custom weights on screen do not total 100% yet: the draft is saved with the
   * same proportions scaled to 100% (a draft cannot hold an incomplete set).
   */
  weightsHeld: boolean;
}

export function draftPayload(state: BuilderState): DraftPayload {
  const members = state.constituents.filter((item) => isSelectable(item.company));
  let weights: number[] | null = null;
  let weightsHeld = false;
  if (state.weightingMethod === "custom" && members.length > 0) {
    if (isComplete(members)) {
      weights = enteredWeights(members);
    } else {
      weightsHeld = true;
      const scaled = members.every((item) => item.bps > 0)
        ? apportion(
            members.map((item) => item.bps),
            TOTAL_BPS,
          )
        : equalBps(members.length);
      weights = scaled.map((bps) => bps / TOTAL_BPS);
    }
  }
  return {
    weightsHeld,
    input: {
      ...(state.id ? { id: state.id } : {}),
      ...metadataPayload(state),
      constituents: members.map((item, index) => constituentPayload(item, weights?.[index])),
      weightingMethod: state.weightingMethod,
      rebalanceFrequency: state.rebalanceFrequency,
      startDate: state.startDate,
      currency: state.currency,
    },
  };
}

function compositionPayload(state: BuilderState): ConstituentPayload[] {
  const weights = state.weightingMethod === "custom" ? enteredWeights(state.constituents) : null;
  return state.constituents.map((item, index) => constituentPayload(item, weights?.[index]));
}

/** `updatePublishedIndex` input. Start date and currency are fixed, so they are not sent. */
export function updatePayload(state: BuilderState, note: string): IndexUpdateInput {
  const trimmed = note.trim();
  return {
    id: state.id ?? "",
    ...metadataPayload(state),
    constituents: compositionPayload(state),
    weightingMethod: state.weightingMethod,
    rebalanceFrequency: state.rebalanceFrequency,
    ...(trimmed ? { note: trimmed } : {}),
  };
}

export function previewPayload(state: BuilderState): IndexPreviewInput {
  return {
    name: state.name.trim().slice(0, 60),
    constituents: compositionPayload(state).map(({ securityId, targetWeight }) => ({
      securityId,
      ...(targetWeight === undefined ? {} : { targetWeight }),
    })),
    weightingMethod: state.weightingMethod,
    rebalanceFrequency: state.rebalanceFrequency,
    startDate: state.startDate,
    currency: state.currency,
    defaultReturnType: state.defaultReturnType,
  };
}

/* ------------------------------------- display ---------------------------------- */

export interface WeightShare {
  key: string;
  label: string;
  /** Fraction of the whole. */
  value: number;
}

/**
 * The weights to draw: equal shares, the entered custom weights, or the market-cap weights the
 * server calculated. `null` while market-cap weights for the current companies are not in yet.
 */
export function weightShares(
  state: Pick<BuilderState, "constituents" | "weightingMethod">,
  marketCapWeights: Readonly<Record<string, number>> | null,
): WeightShare[] | null {
  const { constituents } = state;
  if (state.weightingMethod === "market_cap") {
    if (!marketCapWeights || constituents.some((item) => !(item.id in marketCapWeights))) {
      return null;
    }
  }
  return constituents.map((item) => ({
    key: item.id,
    label: item.company.name,
    value:
      state.weightingMethod === "custom"
        ? item.bps / TOTAL_BPS
        : state.weightingMethod === "market_cap"
          ? (marketCapWeights?.[item.id] ?? 0)
          : 1 / constituents.length,
  }));
}

export interface Coverage {
  countries: { code: string; name: string; count: number }[];
  exchanges: { code: string; count: number }[];
}

/** Where the selected companies are based and listed, most common first. */
export function coverageOf(constituents: readonly BuilderConstituent[]): Coverage {
  const countries = new Map<string, { code: string; name: string; count: number }>();
  const exchanges = new Map<string, { code: string; count: number }>();
  for (const { company } of constituents) {
    const country = countries.get(company.country) ?? {
      code: company.country,
      name: company.countryName,
      count: 0,
    };
    country.count += 1;
    countries.set(company.country, country);
    const exchange = exchanges.get(company.exchangeCode) ?? {
      code: company.exchangeCode,
      count: 0,
    };
    exchange.count += 1;
    exchanges.set(company.exchangeCode, exchange);
  }
  const byCount = <T extends { count: number }>(a: T, b: T) => b.count - a.count;
  return {
    countries: [...countries.values()].sort(byCount),
    exchanges: [...exchanges.values()].sort(byCount),
  };
}

/* ------------------------------------- changes ---------------------------------- */

export interface WeightChange {
  company: BuilderCompany;
  fromBps: number;
  toBps: number;
}

export interface ChangeSummary {
  /** Names of the details that changed ("Name", "Cover", …). */
  details: string[];
  added: BuilderCompany[];
  removed: BuilderCompany[];
  /** Custom weights that changed for companies present before and after. */
  reweighted: WeightChange[];
  method: { from: WeightingMethod; to: WeightingMethod } | null;
  rebalance: { from: RebalanceFrequency; to: RebalanceFrequency } | null;
  /** `true` when saving creates a new version (companies, weights, method or rebalancing). */
  compositionChanged: boolean;
  hasChanges: boolean;
}

/** What an edit of a published index changes, for the review step. */
export function summarizeChanges(before: BuilderState, after: BuilderState): ChangeSummary {
  const details: string[] = [];
  if (before.name.trim() !== after.name.trim()) details.push("Name");
  if (before.tagline.trim() !== after.tagline.trim()) details.push("Description");
  if (before.thesis.trim() !== after.thesis.trim()) details.push("Thesis");
  if (before.category !== after.category) details.push("Category");
  if (before.icon !== after.icon || before.color !== after.color) details.push("Cover");
  if (before.benchmarkId !== after.benchmarkId) details.push("Benchmark");
  if (before.defaultReturnType !== after.defaultReturnType) details.push("Default return type");

  const previous = new Map(before.constituents.map((item) => [item.id, item]));
  const current = new Map(after.constituents.map((item) => [item.id, item]));
  const added = after.constituents.filter((item) => !previous.has(item.id));
  const removed = before.constituents.filter((item) => !current.has(item.id));
  const kept = after.constituents.filter((item) => previous.has(item.id));
  if (kept.some((item) => previous.get(item.id)?.rationale.trim() !== item.rationale.trim())) {
    details.push("Company notes");
  }

  const bothCustom = before.weightingMethod === "custom" && after.weightingMethod === "custom";
  const reweighted = bothCustom
    ? kept.flatMap((item): WeightChange[] => {
        const fromBps = previous.get(item.id)?.bps ?? 0;
        return fromBps === item.bps ? [] : [{ company: item.company, fromBps, toBps: item.bps }];
      })
    : [];
  const method =
    before.weightingMethod === after.weightingMethod
      ? null
      : { from: before.weightingMethod, to: after.weightingMethod };
  const rebalance =
    before.rebalanceFrequency === after.rebalanceFrequency
      ? null
      : { from: before.rebalanceFrequency, to: after.rebalanceFrequency };
  const compositionChanged =
    added.length > 0 ||
    removed.length > 0 ||
    reweighted.length > 0 ||
    method !== null ||
    rebalance !== null;

  return {
    details,
    added: added.map((item) => item.company),
    removed: removed.map((item) => item.company),
    reweighted,
    method,
    rebalance,
    compositionChanged,
    hasChanges: compositionChanged || details.length > 0,
  };
}

/* --------------------------------------- urls ----------------------------------- */

/** The wizard's own address for a step: `/create?draft=…&step=…` or `/i/<slug>/edit?step=…`. */
export function builderHref(
  state: Pick<BuilderState, "mode" | "id" | "slug">,
  step: StepId,
): string {
  const params = new URLSearchParams();
  if (state.mode === "create" && state.id) params.set("draft", state.id);
  params.set("step", step);
  const path = state.mode === "edit" && state.slug ? `/i/${state.slug}/edit` : "/create";
  return `${path}?${params.toString()}`;
}
