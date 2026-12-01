import { describe, expect, it } from "vitest";

import type { IndexEditData } from "@/lib/indices/types";

import {
  blankState,
  builderHref,
  builderReducer,
  canOpenStep,
  defaultStartDate,
  draftBlocker,
  draftPayload,
  nameStepErrors,
  parseStep,
  resolveStep,
  stateFromEditData,
  stepProblem,
  summarizeChanges,
  updatePayload,
  weightShares,
  type BuilderAction,
  type BuilderState,
} from "./state";
import type { BuilderCompany } from "./types";

const TODAY = "2026-11-30";

function company(id: string, overrides: Partial<BuilderCompany> = {}): BuilderCompany {
  return {
    securityId: id,
    symbol: `${id.toUpperCase()}.XNAS`,
    ticker: id.toUpperCase(),
    name: `Company ${id}`,
    description: "",
    mic: "XNAS",
    exchangeCode: "NASDAQ",
    exchangeName: "Nasdaq",
    sector: "Information Technology",
    industry: "Software",
    country: "US",
    countryName: "United States",
    currency: "USD",
    foundedYear: 2000,
    listedSince: "2010-01-04",
    type: "common",
    isActive: true,
    marketCap: 1e9,
    ...overrides,
  };
}

function run(state: BuilderState, ...actions: BuilderAction[]): BuilderState {
  return actions.reduce(builderReducer, state);
}

function named(): BuilderState {
  return run(
    blankState(TODAY),
    { type: "patch", patch: { name: "Robots" } },
    { type: "setCategory", category: "technology" },
  );
}

const add = (...ids: string[]): BuilderAction[] =>
  ids.map((id) => ({ type: "addCompany", company: company(id) }));

describe("steps", () => {
  it("parses only known steps", () => {
    expect(parseStep("weights")).toBe("weights");
    expect(parseStep("nope")).toBeNull();
    expect(parseStep(null)).toBeNull();
  });

  it("opens a step only when every earlier step is complete", () => {
    const state = run(named(), ...add("a"));
    expect(canOpenStep(state, "companies", TODAY)).toBe(true);
    expect(canOpenStep(state, "weights", TODAY)).toBe(false);
    expect(resolveStep(state, "preview", TODAY)).toBe("companies");
    expect(resolveStep(run(state, ...add("b")), "preview", TODAY)).toBe("preview");
  });

  it("defaults the start three years back, never before the data starts", () => {
    expect(defaultStartDate(TODAY)).toBe("2023-11-30");
    expect(defaultStartDate("2019-06-01")).toBe("2018-01-02");
  });
});

describe("name step", () => {
  it("asks for a name of at least three characters and a category", () => {
    const errors = nameStepErrors(blankState(TODAY));
    expect(errors.name).toBeDefined();
    expect(errors.category).toBeDefined();
    const short = run(blankState(TODAY), { type: "patch", patch: { name: "AI" } });
    expect(nameStepErrors(short).name).toMatch(/3 characters/);
    expect(nameStepErrors(named())).toEqual({});
  });

  it("limits the description to one line of 140 characters", () => {
    const state = run(named(), { type: "patch", patch: { tagline: "x".repeat(141) } });
    expect(nameStepErrors(state).tagline).toMatch(/140/);
  });

  it("lets the icon follow the category until one is picked", () => {
    const followed = run(blankState(TODAY), { type: "setCategory", category: "energy" });
    expect(followed.icon).toBe("zap");
    const picked = run(
      blankState(TODAY),
      { type: "setIcon", icon: "rocket" },
      { type: "setCategory", category: "energy" },
    );
    expect(picked.icon).toBe("rocket");
  });
});

describe("companies", () => {
  it("refuses ETFs, delisted securities and duplicates", () => {
    const state = run(
      named(),
      { type: "addCompany", company: company("etf", { type: "etf" }) },
      { type: "addCompany", company: company("old", { isActive: false }) },
      ...add("a", "a"),
    );
    expect(state.constituents.map((item) => item.id)).toEqual(["a"]);
    expect(stepProblem(state, "companies", TODAY)).toBe("Add 1 more company to continue.");
  });

  it("stops at 50 companies", () => {
    const ids = Array.from({ length: 51 }, (_, index) => `c${index}`);
    const state = run(named(), ...add(...ids));
    expect(state.constituents).toHaveLength(50);
  });
});

describe("weights", () => {
  it("starts custom weights from equal and blocks until they total 100%", () => {
    let state = run(named(), ...add("a", "b", "c", "d"), { type: "setMethod", method: "custom" });
    expect(state.constituents.map((item) => item.bps)).toEqual([2500, 2500, 2500, 2500]);
    expect(stepProblem(state, "weights", TODAY)).toBeNull();

    state = run(state, { type: "setWeight", securityId: "a", bps: 4000 });
    expect(stepProblem(state, "weights", TODAY)).toMatch(/115\.00%/);

    state = run(state, { type: "setWeight", securityId: "b", bps: 1000 });
    expect(stepProblem(state, "weights", TODAY)).toBeNull();
  });

  it("keeps a complete custom set at 100% when companies are added", () => {
    const state = run(
      named(),
      ...add("a", "b"),
      { type: "setMethod", method: "custom" },
      ...add("c"),
    );
    expect(state.constituents.reduce((sum, item) => sum + item.bps, 0)).toBe(10_000);
  });

  it("draws equal, custom and market-cap shares", () => {
    const state = run(named(), ...add("a", "b"));
    expect(weightShares(state, null)?.map((share) => share.value)).toEqual([0.5, 0.5]);
    const cap = run(state, { type: "setMethod", method: "market_cap" });
    expect(weightShares(cap, null)).toBeNull();
    expect(weightShares(cap, { a: 0.7, b: 0.3 })?.map((share) => share.value)).toEqual([0.7, 0.3]);
  });
});

describe("drafts", () => {
  it("needs only a name to be saved", () => {
    expect(draftBlocker(blankState(TODAY), TODAY)).toMatch(/Add a name/);
    const unnamedCategory = run(blankState(TODAY), { type: "patch", patch: { name: "Space" } });
    expect(draftBlocker(unnamedCategory, TODAY)).toBeNull();
    // No silent default: the category stays unchosen until the user picks one.
    expect(draftPayload(unnamedCategory).input.category).toBeNull();
    expect(stepProblem(unnamedCategory, "name", TODAY)).toBe("Choose a category.");
  });

  it("reloads a draft saved without a category as still needing one", () => {
    const { state } = stateFromEditData(editData({ status: "draft", category: null }), [
      company("a"),
      company("b"),
    ]);
    expect(state.category).toBeNull();
    expect(stepProblem(state, "name", TODAY)).toBe("Choose a category.");
    expect(canOpenStep(state, "preview", TODAY)).toBe(false);
  });

  it("scales an incomplete custom set to 100% when saving", () => {
    const state = run(
      named(),
      ...add("a", "b"),
      { type: "setMethod", method: "custom" },
      { type: "setWeight", securityId: "a", bps: 3000 },
    );
    const { input, weightsHeld } = draftPayload(state);
    expect(weightsHeld).toBe(true);
    const weights = (input.constituents ?? []).map((item) => item.targetWeight ?? 0);
    expect(weights.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 10);
  });

  it("refuses a start date in the future", () => {
    const state = run(named(), { type: "patch", patch: { startDate: "2027-01-04" } });
    expect(stepProblem(state, "rules", TODAY)).toMatch(/future/);
    expect(draftBlocker(state, TODAY)).toMatch(/start date/);
  });
});

function editData(overrides: Partial<IndexEditData> = {}): IndexEditData {
  const member = (id: string, weight: number, isSelectable = true) => ({
    securityId: id,
    symbol: `${id.toUpperCase()}.XNAS`,
    ticker: id.toUpperCase(),
    name: `Company ${id}`,
    logoUrl: null,
    exchangeCode: "NASDAQ",
    mic: "XNAS",
    sector: "Information Technology",
    country: "US",
    currency: "USD",
    isSelectable,
    targetWeight: weight,
    rationale: "",
    evidence: null,
  });
  return {
    id: "idx1",
    slug: "robots",
    status: "published",
    visibility: "public",
    name: "Robots",
    tagline: "",
    thesis: "",
    category: "technology",
    tags: [],
    icon: "bot",
    color: "cobalt",
    weightingMethod: "custom",
    rebalanceFrequency: "quarterly",
    startDate: "2023-01-03",
    currency: "USD",
    benchmarkId: "sp500",
    defaultReturnType: "total",
    eligibility: null,
    constituents: [member("a", 0.6), member("b", 0.4), member("c", 0, false)].slice(0, 2),
    publishedAt: new Date("2026-01-05T00:00:00Z"),
    versionCount: 1,
    forkedFrom: null,
    ...overrides,
  };
}

describe("editing", () => {
  it("loads a published index in edit mode with its stored weights untouched", () => {
    const { state } = stateFromEditData(editData(), [company("a"), company("b")]);
    expect(state.mode).toBe("edit");
    expect(state.constituents.map((item) => item.bps)).toEqual([6000, 4000]);
    expect(updatePayload(state, "").constituents.map((item) => item.targetWeight)).toEqual([
      0.6, 0.4,
    ]);
  });

  it("drops members of a draft that can no longer be selected", () => {
    const data = editData({
      status: "draft",
      weightingMethod: "equal",
      constituents: [
        ...editData().constituents,
        { ...editData().constituents[0], securityId: "z", name: "Gone Inc", isSelectable: false },
      ],
    });
    const { state, dropped } = stateFromEditData(data, []);
    expect(state.mode).toBe("create");
    expect(dropped).toEqual(["Gone Inc"]);
    expect(state.constituents).toHaveLength(2);
  });

  it("summarizes what an edit changes", () => {
    const { state: before } = stateFromEditData(editData(), [company("a"), company("b")]);
    const renamed = run(before, { type: "patch", patch: { name: "Robots 2" } });
    expect(summarizeChanges(before, renamed)).toMatchObject({
      details: ["Name"],
      compositionChanged: false,
      hasChanges: true,
    });

    const reweighted = run(
      before,
      { type: "setWeight", securityId: "a", bps: 5000 },
      { type: "setWeight", securityId: "b", bps: 5000 },
      ...add("c"),
    );
    const changes = summarizeChanges(before, reweighted);
    expect(changes.compositionChanged).toBe(true);
    expect(changes.added.map((item) => item.securityId)).toEqual(["c"]);
    expect(changes.reweighted.length).toBeGreaterThan(0);
  });
});

describe("addresses", () => {
  it("puts the step and the draft in the URL", () => {
    expect(builderHref({ mode: "create", id: null, slug: null }, "name")).toBe("/create?step=name");
    expect(builderHref({ mode: "create", id: "d1", slug: "x" }, "weights")).toBe(
      "/create?draft=d1&step=weights",
    );
    expect(builderHref({ mode: "edit", id: "i1", slug: "robots" }, "rules")).toBe(
      "/i/robots/edit?step=rules",
    );
  });
});
