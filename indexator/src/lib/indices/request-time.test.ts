import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { client } from "@/lib/db";
import { prepareDefaultTestDb } from "@/lib/db/testing";
import { newId } from "@/lib/utils/ids";

import * as api from "./index";

/**
 * Stands in for Next's `io()`: it never resolves while a prerender is simulated (exactly what
 * Next does outside a cache scope) and resolves at once during a "request".
 */
const gate = vi.hoisted(() => ({ prerendering: false, calls: 0 }));

vi.mock("next/cache", () => ({
  io: () => {
    gate.calls += 1;
    return gate.prerendering ? new Promise<void>(() => undefined) : Promise.resolve();
  },
}));

const RealDate = Date;
let clockReads = 0;

/** Counts reads of the current time: `new Date()` and `Date.now()`. */
class CountingDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length === 0) {
      clockReads += 1;
      super();
    } else {
      super(...(args as [number]));
    }
  }

  static override now(): number {
    clockReads += 1;
    return RealDate.now();
  }
}

const slug = "some-index";
const id = newId();
const previewInput = {
  constituents: [{ securityId: newId() }, { securityId: newId() }],
  startDate: "2024-01-02",
};

/** Every exported function that reads the clock or the database, with a call that reaches the read. */
const requestTimeReads: Record<string, () => Promise<unknown>> = {
  findVisibleIndexBySlug: () => api.findVisibleIndexBySlug(slug, null),
  findVisibleIndexById: () => api.findVisibleIndexById(id, null),
  getIndexDetail: () => api.getIndexDetail(slug, null),
  getIndexSeries: () => api.getIndexSeries(slug, null, { period: "1D", withBenchmark: true }),
  compareIndices: () => api.compareIndices([slug, "another-index"], null),
  getIndexCsv: () => api.getIndexCsv(slug, null, "values"),
  getIndexForEdit: () => api.getIndexForEdit(slug, id),
  listIndexCards: () => api.listIndexCards({ sort: "trending", createdWithinDays: 7 }, null),
  getIndexCard: () => api.getIndexCard(slug, null),
  countIndexCards: () => api.countIndexCards({ country: "US", minConstituents: 2 }, null),
  getIndexListFacets: () => api.getIndexListFacets(),
  getUserIndices: () => api.getUserIndices(id, null, "published"),
  getFollowedIndices: () => api.getFollowedIndices(id),
  getProfileFollowedIndices: () => api.getProfileFollowedIndices(id, null),
  getSavedIndices: () => api.getSavedIndices(id),
  getSimilarIndices: () =>
    api.getSimilarIndices({ id, category: "technology", currentVersionId: null }, null),
  getSecurityIndexMemberships: () => api.getSecurityIndexMemberships(id, null),
  getFollowedIndicesSummary: () => api.getFollowedIndicesSummary(id),
  computeIndex: () => api.computeIndex(id),
  ensureIndexFresh: () => api.ensureIndexFresh(id),
  refreshAllIndices: () => api.refreshAllIndices(),
  ensureListedIndicesFresh: () => api.ensureListedIndicesFresh(),
  previewIndex: () => api.previewIndex(previewInput),
  checkSlugAvailability: () => api.checkSlugAvailability({ slug }),
  suggestIndexSlug: () => api.suggestIndexSlug("Some Index"),
};

/** Pure helpers: no clock, no database. */
const pure = [
  "canEditIndex",
  "canViewIndex",
  "isPubliclyVisible",
  "publiclyVisible",
  "visibleToViewer",
  "buildIndexSpec",
  "liveFromOf",
  "parseIndexListParams",
  "indexCacheTag",
  "userIndicesCacheTag",
];

/** Mutations only run inside Server Actions, which are requests by definition. */
const mutations = [
  "saveDraft",
  "publishIndex",
  "updatePublishedIndex",
  "setVisibility",
  "deleteIndex",
  "duplicateIndex",
];

const statements = () =>
  [client.execute, client.batch, client.transaction].reduce(
    (sum, method) => sum + vi.mocked(method).mock.calls.length,
    0,
  );

beforeAll(async () => {
  await prepareDefaultTestDb();
  vi.spyOn(client, "execute");
  vi.spyOn(client, "batch");
  vi.spyOn(client, "transaction");
  globalThis.Date = CountingDate as DateConstructor;
});

afterAll(() => {
  globalThis.Date = RealDate;
  vi.restoreAllMocks();
});

describe("request-time boundary", () => {
  it("classifies every function the module exports", () => {
    const exported = Object.entries(api)
      .filter(([, value]) => typeof value === "function")
      .map(([name]) => name)
      .sort();
    expect(exported).toEqual([...Object.keys(requestTimeReads), ...pure, ...mutations].sort());
  });

  it("reads neither the clock nor the database while a page is being prerendered", async () => {
    gate.prerendering = true;
    gate.calls = 0;
    clockReads = 0;
    const before = statements();
    try {
      for (const [name, call] of Object.entries(requestTimeReads)) {
        const calls = gate.calls;
        void call();
        // Everything a call does before its first real wait happens within a few microtasks.
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(gate.calls, `${name} never asked for the request`).toBeGreaterThan(calls);
        expect(clockReads, `${name} read the clock during a prerender`).toBe(0);
        expect(statements() - before, `${name} queried the database during a prerender`).toBe(0);
      }
    } finally {
      gate.prerendering = false;
    }
  });

  it("runs normally during a request", async () => {
    clockReads = 0;
    const before = statements();
    expect(await api.listIndexCards({}, null)).toEqual({ items: [], nextCursor: null });
    expect(await api.getIndexDetail(slug, null)).toBeNull();
    expect(await api.getIndexCard(slug, null)).toBeNull();
    expect(await api.checkSlugAvailability({ slug })).toEqual({ slug, available: true });
    expect(statements()).toBeGreaterThan(before);
    expect(clockReads).toBeGreaterThan(0);
  });
});
