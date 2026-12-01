import { and, asc, count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  db,
  indexConstituents,
  indexFollows,
  indexStats,
  indexValues,
  indexVersions,
  indices,
  securities,
} from "@/lib/db";

import { loadIndexVersions } from "./compute";
import {
  checkSlugAvailability,
  deleteIndex,
  duplicateIndex,
  publishIndex,
  saveDraft,
  setVisibility,
  suggestIndexSlug,
  updatePublishedIndex,
} from "./mutations";
import { getIndexDetail, getIndexForEdit } from "./queries";
import {
  createDraft,
  createPublished,
  draftInput,
  members,
  seedIndexFixtures,
  unwrap,
  type IndexFixtures,
} from "./testing";

const T0 = new Date("2026-11-20T12:00:00Z");

let f: IndexFixtures;

beforeAll(async () => {
  vi.setSystemTime(T0);
  f = await seedIndexFixtures();
});

afterAll(() => {
  vi.useRealTimers();
});

async function indexRow(id: string) {
  const [row] = await db.select().from(indices).where(eq(indices.id, id));
  return row;
}

async function storedWeights(indexId: string) {
  const versions = await loadIndexVersions(indexId);
  return versions[versions.length - 1].constituents.map((member) => member.targetWeight);
}

const total = (weights: number[]) => weights.reduce((sum, weight) => sum + weight, 0);

describe("saveDraft", () => {
  it("creates a private draft with version 1 and equal target weights", async () => {
    const draft = await createDraft(f, f.alice, { name: "My First Idea" });
    expect(draft.slug).toBe("my-first-idea");
    expect(await indexRow(draft.id)).toMatchObject({
      ownerId: f.alice,
      status: "draft",
      visibility: "private",
      publishedAt: null,
      baseValue: 1000,
      startDate: "2024-01-02",
      currency: "USD",
      benchmarkId: "sp500",
      forkedFromId: null,
      isExample: false,
      isEditorPick: false,
    });
    const [version] = await loadIndexVersions(draft.id);
    expect(version).toMatchObject({
      version: 1,
      effectiveFrom: "2024-01-02",
      weightingMethod: "equal",
      rebalanceFrequency: "quarterly",
    });
    expect((await indexRow(draft.id)).currentVersionId).toBe(version.id);
    expect(version.constituents.map((member) => member.position)).toEqual([0, 1, 2]);
    for (const member of version.constituents) expect(member.targetWeight).toBeCloseTo(1 / 3, 15);

    // A second draft with the same name gets its own address.
    const twin = await createDraft(f, f.alice, { name: "My First Idea" });
    expect(twin.slug).toBe("my-first-idea-2");
    // Nothing is computed for a draft until somebody looks at it.
    const [cached] = await db.select({ rows: count() }).from(indexStats);
    expect(cached.rows).toBe(0);
  });

  it("stores custom weights that total exactly 100%", async () => {
    const exact = await createDraft(f, f.alice, {
      name: "Custom Exact",
      weightingMethod: "custom",
      constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "JPM.XNYS"], [0.5, 0.3, 0.2]),
    });
    expect(await storedWeights(exact.id)).toEqual([0.5, 0.3, 0.2]);

    // Within the tolerance, but not exactly 1: rescaled on the way in.
    const rounded = await createDraft(f, f.alice, {
      name: "Custom Rounded",
      weightingMethod: "custom",
      constituents: members(
        f,
        ["AAPL.XNAS", "MSFT.XNAS", "JPM.XNYS"],
        [0.3333333, 0.3333333, 0.3333333],
      ),
    });
    const weights = await storedWeights(rounded.id);
    expect(Math.abs(total(weights) - 1)).toBeLessThan(1e-12);
    expect(weights[0]).toBeCloseTo(1 / 3, 9);
  });

  it("recomputes market-cap weights so they total 100%", async () => {
    const draft = await createDraft(f, f.alice, {
      name: "Cap Weighted",
      weightingMethod: "market_cap",
      constituents: members(
        f,
        ["AAPL.XNAS", "ASML.XAMS", "PETR4.BVMF", "JPM.XNYS"],
        [0.9, 0.1, 0, 0],
      ),
    });
    const weights = await storedWeights(draft.id);
    expect(total(weights)).toBeCloseTo(1, 12);
    expect(weights.every((weight) => weight > 0 && weight < 1)).toBe(true);
    expect(new Set(weights.map((weight) => weight.toFixed(8))).size).toBe(4);
  });

  it("rejects invalid input and saves nothing", async () => {
    const [before] = await db.select({ rows: count() }).from(indices);
    const three = ["AAPL.XNAS", "MSFT.XNAS", "JPM.XNYS"];
    const cases: [string, Record<string, unknown>, string][] = [
      [
        "weights below 100%",
        { weightingMethod: "custom", constituents: members(f, three, [0.5, 0.3, 0.1]) },
        "weights",
      ],
      [
        "weights above 100%",
        { weightingMethod: "custom", constituents: members(f, three, [0.5, 0.3, 0.3]) },
        "weights",
      ],
      [
        "a zero weight",
        { weightingMethod: "custom", constituents: members(f, three, [0.5, 0.5, 0]) },
        "weights",
      ],
      [
        "a missing weight",
        { weightingMethod: "custom", constituents: members(f, three) },
        "weights",
      ],
      [
        "a negative weight",
        { weightingMethod: "custom", constituents: members(f, three, [0.7, 0.6, -0.3]) },
        "constituents",
      ],
      [
        "a duplicate company",
        { constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "AAPL.XNAS"]) },
        "constituents",
      ],
      ["an ETF", { constituents: members(f, ["AAPL.XNAS", "SPY.ARCX"]) }, "constituents"],
      [
        "a delisted company",
        { constituents: members(f, ["AAPL.XNAS", "GONE.XNYS"]) },
        "constituents",
      ],
      ["an unknown company", { constituents: [{ securityId: "doesnotexist" }] }, "constituents"],
      [
        "too many companies",
        { constituents: Array.from({ length: 51 }, (_, i) => ({ securityId: `fake${i}` })) },
        "constituents",
      ],
      ["a start before the data", { startDate: "2018-01-01" }, "startDate"],
      ["a start in the future", { startDate: "2026-11-22" }, "startDate"],
      ["a malformed date", { startDate: "2024-13-40" }, "startDate"],
      ["an unknown category", { category: "memes" }, "category"],
      ["an unknown method", { weightingMethod: "momentum" }, "weightingMethod"],
      ["an unknown frequency", { rebalanceFrequency: "daily" }, "rebalanceFrequency"],
      ["an unknown currency", { currency: "CHF" }, "currency"],
      ["an unknown benchmark", { benchmarkId: "bitcoin" }, "benchmarkId"],
      ["a benchmark that is not loaded", { benchmarkId: "nasdaq100" }, "benchmarkId"],
      ["an unknown return type", { defaultReturnType: "gross" }, "defaultReturnType"],
      ["a blank name", { name: "  " }, "name"],
      ["a tagline that is too long", { tagline: "x".repeat(161) }, "tagline"],
      ["too many tags", { tags: Array.from({ length: 9 }, (_, i) => `tag-${i}`) }, "tags"],
    ];
    for (const [label, overrides, field] of cases) {
      const result = await saveDraft(f.alice, { ...draftInput(f), ...overrides });
      expect(result.ok, label).toBe(false);
      if (!result.ok) {
        expect(result.code, label).toBe("invalid");
        expect(Object.keys(result.fieldErrors ?? {}), label).toContain(field);
      }
    }
    const [after] = await db.select({ rows: count() }).from(indices);
    expect(after.rows).toBe(before.rows);
  });

  it("accepts today's date in any timezone as the start", async () => {
    // 20 Nov 12:00 UTC is already 21 Nov in Auckland.
    unwrap(
      await saveDraft(f.alice, draftInput(f, { name: "Starts Tomorrow", startDate: "2026-11-21" })),
    );
  });

  it("lets a draft be incomplete", async () => {
    const empty = await createDraft(f, f.alice, { name: "Just A Name", constituents: [] });
    expect((await loadIndexVersions(empty.id))[0].constituents).toEqual([]);
    const single = await createDraft(f, f.alice, {
      name: "One Company",
      weightingMethod: "custom",
      constituents: members(f, ["AAPL.XNAS"], [1]),
    });
    expect(await storedWeights(single.id)).toEqual([1]);
  });

  it("updates a draft in place and keeps its address", async () => {
    const draft = await createDraft(f, f.alice, { name: "Work In Progress" });
    const saved = unwrap(
      await saveDraft(f.alice, {
        ...draftInput(f, {
          name: "Renamed Work",
          tagline: "  Now   with a tagline. ",
          tags: ["Clean Energy", "#clean-energy", "AI"],
          weightingMethod: "custom",
          rebalanceFrequency: "none",
          startDate: "2022-06-01",
          currency: "EUR",
          benchmarkId: null,
          constituents: [
            {
              securityId: f.sec("ASML.XAMS"),
              targetWeight: 0.6,
              rationale: " Lithography  leader. ",
            },
            {
              securityId: f.sec("SHEL.XLON"),
              targetWeight: 0.4,
              evidence: {
                claim: "Listed in London",
                sourceUrl: "https://example.com/listing",
                sourceTitle: "Exchange notice",
                checkedOn: "2026-10-01",
              },
            },
          ],
        }),
        id: draft.id,
      }),
    );
    expect(saved).toMatchObject({ id: draft.id, slug: draft.slug });
    expect(await indexRow(draft.id)).toMatchObject({
      name: "Renamed Work",
      tagline: "Now with a tagline.",
      tags: ["clean-energy", "ai"],
      startDate: "2022-06-01",
      currency: "EUR",
      benchmarkId: null,
      status: "draft",
    });
    const versions = await loadIndexVersions(draft.id);
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({
      version: 1,
      effectiveFrom: "2022-06-01",
      weightingMethod: "custom",
      rebalanceFrequency: "none",
    });
    expect(versions[0].constituents).toMatchObject([
      {
        securityId: f.sec("ASML.XAMS"),
        targetWeight: 0.6,
        rationale: "Lithography leader.",
        evidence: null,
      },
      {
        securityId: f.sec("SHEL.XLON"),
        targetWeight: 0.4,
        rationale: null,
        evidence: { claim: "Listed in London" },
      },
    ]);

    const edit = await getIndexForEdit(draft.slug, f.alice);
    expect(edit).toMatchObject({
      name: "Renamed Work",
      weightingMethod: "custom",
      versionCount: 1,
    });
    expect(
      edit?.constituents.map((item) => [item.ticker, item.targetWeight, item.isSelectable]),
    ).toEqual([
      ["ASML", 0.6, true],
      ["SHEL", 0.4, true],
    ]);
  });

  it("refuses to touch a published index", async () => {
    const published = await createPublished(f, f.alice, { name: "Already Out" });
    const result = await saveDraft(f.alice, {
      ...draftInput(f, { name: "Rewrite" }),
      id: published.id,
    });
    expect(result).toMatchObject({ ok: false, code: "conflict" });
    expect((await indexRow(published.id)).name).toBe("Already Out");
  });
});

describe("a draft without a category", () => {
  it("is saved and read back as not chosen, and cannot be published until one is picked", async () => {
    const draft = unwrap(
      await saveDraft(f.alice, draftInput(f, { name: "No Category Yet", category: null })),
    );
    expect(await indexRow(draft.id)).toMatchObject({ categoryChosen: false, status: "draft" });
    // The builder gets "not chosen", never a default it would show as the creator's pick.
    expect((await getIndexForEdit(draft.slug, f.alice))?.category).toBeNull();

    const refused = await publishIndex(f.alice, { id: draft.id, visibility: "public" });
    expect(refused).toMatchObject({
      ok: false,
      code: "invalid",
      fieldErrors: { category: ["Choose a category before publishing."] },
    });
    expect((await indexRow(draft.id)).status).toBe("draft");

    // A duplicate of it has not chosen either.
    const copy = unwrap(await duplicateIndex(draft.slug, f.alice));
    expect((await indexRow(copy.id)).categoryChosen).toBe(false);

    unwrap(
      await saveDraft(f.alice, {
        ...draftInput(f, { name: "No Category Yet", category: "energy" }),
        id: draft.id,
      }),
    );
    expect(await indexRow(draft.id)).toMatchObject({ category: "energy", categoryChosen: true });
    expect((await getIndexForEdit(draft.slug, f.alice))?.category).toBe("energy");
    unwrap(await publishIndex(f.alice, { id: draft.id, visibility: "private" }));
    expect((await indexRow(draft.id)).status).toBe("published");

    // Choosing and then clearing again is "not chosen" again.
    const second = unwrap(await saveDraft(f.alice, draftInput(f, { name: "Chosen Then Not" })));
    expect((await indexRow(second.id)).categoryChosen).toBe(true);
    unwrap(
      await saveDraft(f.alice, {
        ...draftInput(f, { name: "Chosen Then Not", category: null }),
        id: second.id,
      }),
    );
    expect((await getIndexForEdit(second.slug, f.alice))?.category).toBeNull();
  });

  it("a published index always needs one", async () => {
    const index = await createPublished(f, f.alice, { name: "Category Required" });
    const result = await updatePublishedIndex(f.alice, {
      ...draftInput(f, { name: "Category Required" }),
      id: index.id,
      category: null,
    });
    expect(result).toMatchObject({ ok: false, code: "invalid" });
    if (!result.ok) expect(Object.keys(result.fieldErrors ?? {})).toEqual(["category"]);
  });
});

describe("publishIndex", () => {
  it("publishes a valid draft, sets the live inception and computes its values", async () => {
    const draft = await createDraft(f, f.alice, { name: "Ready To Go" });
    const result = unwrap(
      await publishIndex(f.alice, { id: draft.id, visibility: "public", slug: "Ready-To-Go-2026" }),
    );
    expect(result).toMatchObject({ slug: "ready-to-go-2026", visibility: "public" });
    expect(await indexRow(draft.id)).toMatchObject({
      status: "published",
      visibility: "public",
      slug: "ready-to-go-2026",
      publishedAt: T0,
    });
    const [values] = await db
      .select({ rows: count() })
      .from(indexValues)
      .where(eq(indexValues.indexId, draft.id));
    expect(values.rows).toBeGreaterThan(700);
    expect(await getIndexDetail("ready-to-go-2026", null)).toMatchObject({ hasTrackRecord: true });
    expect(await getIndexDetail(draft.slug, null)).toBeNull();
  });

  it("can publish privately", async () => {
    const index = await createPublished(
      f,
      f.alice,
      { name: "For My Eyes" },
      { visibility: "private" },
    );
    expect(await indexRow(index.id)).toMatchObject({ status: "published", visibility: "private" });
    expect(await getIndexDetail(index.slug, { id: f.bob })).toBeNull();
    expect(await getIndexDetail(index.slug, { id: f.alice })).not.toBeNull();
  });

  it("rejects drafts that are not complete", async () => {
    const tooFew = await createDraft(f, f.alice, {
      name: "Too Few",
      constituents: members(f, ["AAPL.XNAS"]),
    });
    const none = await createDraft(f, f.alice, { name: "Nothing Yet", constituents: [] });
    for (const draft of [tooFew, none]) {
      const result = await publishIndex(f.alice, { id: draft.id, visibility: "public" });
      expect(result).toMatchObject({ ok: false, code: "invalid" });
      if (!result.ok) expect(result.fieldErrors?.constituents?.[0]).toMatch(/at least 2 companies/);
      expect((await indexRow(draft.id)).status).toBe("draft");
    }

    // A company was delisted after it was added to the draft.
    const stale = await createDraft(f, f.alice, { name: "Stale Member" });
    await db
      .update(securities)
      .set({ isActive: false })
      .where(eq(securities.id, f.sec("JPM.XNYS")));
    const delisted = await publishIndex(f.alice, { id: stale.id, visibility: "public" });
    await db
      .update(securities)
      .set({ isActive: true })
      .where(eq(securities.id, f.sec("JPM.XNYS")));
    expect(delisted).toMatchObject({ ok: false, code: "invalid" });
    if (!delisted.ok) expect(delisted.fieldErrors?.constituents?.[0]).toMatch(/JPM/);

    // Weights that were tampered with in storage no longer total 100%.
    const skewed = await createDraft(f, f.alice, {
      name: "Skewed",
      weightingMethod: "custom",
      constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS"], [0.5, 0.5]),
    });
    const [version] = await loadIndexVersions(skewed.id);
    await db
      .update(indexConstituents)
      .set({ targetWeight: 0.2 })
      .where(
        and(
          eq(indexConstituents.versionId, version.id),
          eq(indexConstituents.securityId, f.sec("MSFT.XNAS")),
        ),
      );
    const weights = await publishIndex(f.alice, { id: skewed.id, visibility: "public" });
    expect(weights).toMatchObject({ ok: false, code: "invalid" });
    if (!weights.ok) expect(weights.fieldErrors?.weights?.[0]).toMatch(/must total 100%/);

    // A start date that has slipped into the future.
    const future = await createDraft(f, f.alice, { name: "Future Start" });
    await db.update(indices).set({ startDate: "2027-01-04" }).where(eq(indices.id, future.id));
    expect(await publishIndex(f.alice, { id: future.id, visibility: "public" })).toMatchObject({
      ok: false,
      fieldErrors: { startDate: [expect.stringMatching(/future/)] },
    });
  });

  it("validates the custom address: format, reserved words and uniqueness", async () => {
    const first = await createDraft(f, f.alice, { name: "Slug One" });
    const second = await createDraft(f, f.bob, { name: "Slug Two" });
    for (const slug of [
      "ab",
      "has space",
      "-leading",
      "explore",
      "edit",
      "ü".repeat(5),
      "a".repeat(61),
    ]) {
      const result = await publishIndex(f.alice, { id: first.id, visibility: "public", slug });
      expect(result.ok, slug).toBe(false);
      if (!result.ok) expect(Object.keys(result.fieldErrors ?? {}), slug).toEqual(["slug"]);
    }
    expect(await publishIndex(f.alice, { id: first.id, visibility: "invisible" })).toMatchObject({
      ok: false,
      code: "invalid",
    });

    unwrap(
      await publishIndex(f.alice, { id: first.id, visibility: "public", slug: "shared-address" }),
    );
    const clash = await publishIndex(f.bob, {
      id: second.id,
      visibility: "public",
      slug: "SHARED-address",
    });
    expect(clash).toMatchObject({
      ok: false,
      code: "invalid",
      fieldErrors: { slug: ["This address is already taken."] },
    });
    expect((await indexRow(second.id)).status).toBe("draft");

    expect(await checkSlugAvailability({ slug: "shared-address" })).toMatchObject({
      available: false,
    });
    expect(
      await checkSlugAvailability({ slug: " Shared-Address ", indexId: first.id }, f.alice),
    ).toMatchObject({
      available: true,
      slug: "shared-address",
    });
    // Somebody else's index id changes nothing: it would confirm which id owns the address.
    for (const stranger of [f.bob, null]) {
      expect(
        await checkSlugAvailability({ slug: "shared-address", indexId: first.id }, stranger),
      ).toMatchObject({ available: false });
    }
    expect(await checkSlugAvailability({ slug: "library" })).toMatchObject({ available: false });
    expect(await checkSlugAvailability({ slug: "x" })).toMatchObject({ available: false });
    expect(await checkSlugAvailability({ slug: "free-address" })).toEqual({
      slug: "free-address",
      available: true,
    });
    expect(await suggestIndexSlug("Shared Address")).toBe("shared-address-2");
    expect(await suggestIndexSlug("Explore")).toMatch(/^explore-[a-z0-9]+$/);

    // The second draft can still be published under its own address.
    expect(unwrap(await publishIndex(f.bob, { id: second.id, visibility: "public" })).slug).toBe(
      second.slug,
    );
    expect(await publishIndex(f.bob, { id: second.id, visibility: "public" })).toMatchObject({
      ok: false,
      code: "conflict",
    });
  });
});

describe("updatePublishedIndex", () => {
  const update = (id: string, overrides: Record<string, unknown> = {}) => ({
    ...draftInput(f),
    id,
    weightingMethod: "equal",
    rebalanceFrequency: "quarterly",
    ...overrides,
  });

  it("edits metadata in place without creating a version or touching values", async () => {
    const index = await createPublished(f, f.alice, { name: "Metadata Only" });
    const before = await db
      .select()
      .from(indexValues)
      .where(eq(indexValues.indexId, index.id))
      .orderBy(asc(indexValues.date));
    const [statsBefore] = await db
      .select()
      .from(indexStats)
      .where(eq(indexStats.indexId, index.id));

    const result = unwrap(
      await updatePublishedIndex(
        f.alice,
        update(index.id, {
          name: "Metadata Only, Renamed",
          thesis: "A longer thesis.\n\n\n\nWith paragraphs.",
          category: "finance",
          color: "emerald",
          defaultReturnType: "price",
          // Same companies in a different order, with a rationale added.
          constituents: [
            { securityId: f.sec("JPM.XNYS"), rationale: "Largest US bank by assets." },
            { securityId: f.sec("AAPL.XNAS") },
            { securityId: f.sec("MSFT.XNAS") },
          ],
        }),
      ),
    );
    expect(result).toMatchObject({
      compositionChanged: false,
      version: 1,
      effectiveFrom: "2024-01-02",
      slug: index.slug,
    });
    expect(await indexRow(index.id)).toMatchObject({
      name: "Metadata Only, Renamed",
      thesis: "A longer thesis.\n\nWith paragraphs.",
      category: "finance",
      defaultReturnType: "price",
      status: "published",
    });
    const versions = await loadIndexVersions(index.id);
    expect(versions).toHaveLength(1);
    expect(versions[0].constituents.map((member) => [member.securityId, member.rationale])).toEqual(
      [
        [f.sec("JPM.XNYS"), "Largest US bank by assets."],
        [f.sec("AAPL.XNAS"), null],
        [f.sec("MSFT.XNAS"), null],
      ],
    );
    expect(
      await db
        .select()
        .from(indexValues)
        .where(eq(indexValues.indexId, index.id))
        .orderBy(asc(indexValues.date)),
    ).toEqual(before);
    const [statsAfter] = await db.select().from(indexStats).where(eq(indexStats.indexId, index.id));
    expect(statsAfter.computedAt).toEqual(statsBefore.computedAt);
  });

  it("turns a composition change into a new version effective the next trading day", async () => {
    const index = await createPublished(f, f.alice, { name: "Evolving" });
    const added = unwrap(
      await updatePublishedIndex(
        f.alice,
        update(index.id, {
          name: "Evolving",
          constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "JPM.XNYS", "NVDA.XNAS"]),
          note: "Added Nvidia.",
        }),
      ),
    );
    // Friday 20 Nov: the latest close is Thursday's, so the change applies from Friday.
    expect(added).toMatchObject({
      compositionChanged: true,
      version: 2,
      effectiveFrom: "2026-11-20",
    });
    let versions = await loadIndexVersions(index.id);
    expect(
      versions.map((version) => [
        version.version,
        version.effectiveFrom,
        version.constituents.length,
      ]),
    ).toEqual([
      [1, "2024-01-02", 3],
      [2, "2026-11-20", 4],
    ]);
    expect((await indexRow(index.id)).currentVersionId).toBe(versions[1].id);
    expect(versions[1].note).toBe("Added Nvidia.");
    for (const member of versions[1].constituents)
      expect(member.targetWeight).toBeCloseTo(0.25, 15);

    const detail = await getIndexDetail(index.slug, null);
    expect(detail).toMatchObject({
      compositionPending: true,
      compositionEffectiveFrom: "2026-11-20",
    });
    expect(detail?.constituents).toHaveLength(4);
    expect(
      detail?.constituents.every((row) => row.currentWeight === null && row.targetWeight === 0.25),
    ).toBe(true);
    expect(detail?.versions[0]).toMatchObject({ version: 2, isPending: true, isCurrent: true });
    const [card] = (await (await import("./cards")).listIndexCards({ ids: [index.id] }, null))
      .items;
    expect(card.constituentsCount).toBe(4);

    // A second change before the version took effect amends it instead of stacking another one.
    const amended = unwrap(
      await updatePublishedIndex(
        f.alice,
        update(index.id, {
          name: "Evolving",
          rebalanceFrequency: "monthly",
          constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "NVDA.XNAS"]),
        }),
      ),
    );
    expect(amended).toMatchObject({
      compositionChanged: true,
      version: 2,
      effectiveFrom: "2026-11-20",
    });
    versions = await loadIndexVersions(index.id);
    expect(versions).toHaveLength(2);
    expect(versions[0].constituents).toHaveLength(3);
    expect(versions[0].rebalanceFrequency).toBe("quarterly");
    expect(versions[1]).toMatchObject({ rebalanceFrequency: "monthly", note: null });
    expect(versions[1].constituents.map((member) => member.securityId)).toEqual(
      ["AAPL.XNAS", "MSFT.XNAS", "NVDA.XNAS"].map(f.sec),
    );

    // Once it has taken effect, the next change is version 3.
    vi.setSystemTime(new Date("2026-11-24T12:00:00Z"));
    const third = unwrap(
      await updatePublishedIndex(
        f.alice,
        update(index.id, {
          name: "Evolving",
          weightingMethod: "custom",
          rebalanceFrequency: "monthly",
          constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "NVDA.XNAS"], [0.5, 0.25, 0.25]),
        }),
      ),
    );
    expect(third).toMatchObject({
      compositionChanged: true,
      version: 3,
      effectiveFrom: "2026-11-24",
    });
    // Changing only an entered weight is a methodology change too.
    vi.setSystemTime(new Date("2026-11-26T12:00:00Z"));
    const fourth = unwrap(
      await updatePublishedIndex(
        f.alice,
        update(index.id, {
          name: "Evolving",
          weightingMethod: "custom",
          rebalanceFrequency: "monthly",
          constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "NVDA.XNAS"], [0.4, 0.3, 0.3]),
        }),
      ),
    );
    expect(fourth).toMatchObject({
      compositionChanged: true,
      version: 4,
      effectiveFrom: "2026-11-26",
    });
    const [stored] = await db
      .select({ rows: count() })
      .from(indexVersions)
      .where(eq(indexVersions.indexId, index.id));
    expect(stored.rows).toBe(4);
    vi.setSystemTime(T0);
  });

  it("keeps a delisted member but does not let one be added", async () => {
    const index = await createPublished(f, f.alice, { name: "Holds A Delisting" });
    await db
      .update(securities)
      .set({ isActive: false })
      .where(eq(securities.id, f.sec("JPM.XNYS")));
    try {
      const kept = await updatePublishedIndex(
        f.alice,
        update(index.id, { name: "Holds A Delisting", tagline: "Edited." }),
      );
      expect(kept).toMatchObject({ ok: true, compositionChanged: false });
      const adding = await updatePublishedIndex(
        f.alice,
        update(index.id, {
          constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "JPM.XNYS", "GONE.XNYS"]),
        }),
      );
      expect(adding).toMatchObject({ ok: false, code: "invalid" });
      if (!adding.ok) expect(adding.fieldErrors?.constituents?.[0]).toMatch(/GONE/);
    } finally {
      await db
        .update(securities)
        .set({ isActive: true })
        .where(eq(securities.id, f.sec("JPM.XNYS")));
    }
  });

  it("rejects what a published index cannot change", async () => {
    const index = await createPublished(f, f.alice, { name: "Fixed Facts" });
    const draft = await createDraft(f, f.alice, { name: "Still A Draft" });
    expect(
      await updatePublishedIndex(f.alice, update(index.id, { startDate: "2023-01-03" })),
    ).toMatchObject({
      ok: false,
      fieldErrors: { startDate: [expect.stringMatching(/cannot be changed/)] },
    });
    expect(
      await updatePublishedIndex(f.alice, update(index.id, { currency: "EUR" })),
    ).toMatchObject({
      ok: false,
      fieldErrors: { currency: [expect.stringMatching(/cannot be changed/)] },
    });
    expect(
      await updatePublishedIndex(
        f.alice,
        update(index.id, { constituents: members(f, ["AAPL.XNAS"]) }),
      ),
    ).toMatchObject({
      ok: false,
      code: "invalid",
    });
    expect(
      await updatePublishedIndex(
        f.alice,
        update(index.id, {
          weightingMethod: "custom",
          constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS"], [0.6, 0.6]),
        }),
      ),
    ).toMatchObject({
      ok: false,
      fieldErrors: { weights: [expect.stringMatching(/must total 100%/)] },
    });
    expect(await updatePublishedIndex(f.alice, update(draft.id))).toMatchObject({
      ok: false,
      code: "conflict",
    });
    expect(await loadIndexVersions(index.id)).toHaveLength(1);
  });
});

describe("setVisibility and deleteIndex", () => {
  it("switches a published index between public and private", async () => {
    const index = await createPublished(f, f.alice, { name: "Now You See Me" });
    expect(await getIndexDetail(index.slug, null)).not.toBeNull();
    unwrap(await setVisibility(f.alice, { id: index.id, visibility: "private" }));
    expect(await getIndexDetail(index.slug, null)).toBeNull();
    expect(await getIndexDetail(index.slug, { id: f.alice })).toMatchObject({
      badges: expect.arrayContaining(["private"]),
    });
    unwrap(await setVisibility(f.alice, { id: index.id, visibility: "public" }));
    expect(await getIndexDetail(index.slug, null)).not.toBeNull();

    const draft = await createDraft(f, f.alice, { name: "Hidden Draft" });
    expect(await setVisibility(f.alice, { id: draft.id, visibility: "public" })).toMatchObject({
      ok: false,
      code: "conflict",
    });
    expect(await getIndexDetail(draft.slug, null)).toBeNull();
    expect(await setVisibility(f.alice, { id: index.id, visibility: "secret" })).toMatchObject({
      ok: false,
      code: "invalid",
    });
  });

  it("deletes an index with everything attached to it", async () => {
    const index = await createPublished(f, f.alice, { name: "Short Lived" });
    await db.insert(indexFollows).values({ userId: f.bob, indexId: index.id });
    unwrap(await deleteIndex(f.alice, { id: index.id }));
    expect(await indexRow(index.id)).toBeUndefined();
    for (const table of [indexValues, indexStats, indexFollows, indexVersions] as const) {
      const [left] = await db
        .select({ rows: count() })
        .from(table)
        .where(eq(table.indexId, index.id));
      expect(left.rows).toBe(0);
    }
    expect(await deleteIndex(f.alice, { id: index.id })).toMatchObject({
      ok: false,
      code: "not_found",
    });
    expect(await getIndexDetail(index.slug, { id: f.alice })).toBeNull();
  });
});

describe("duplicateIndex", () => {
  it("creates an attributed private draft that outlives its source", async () => {
    const source = await createPublished(f, f.alice, {
      name: "The Original",
      tagline: "Where it started.",
      thesis: "The original thesis.",
      category: "energy",
      tags: ["origin"],
      weightingMethod: "custom",
      rebalanceFrequency: "annual",
      startDate: "2023-03-01",
      constituents: [
        { securityId: f.sec("XOM.XNYS"), targetWeight: 0.5, rationale: "Integrated major." },
        { securityId: f.sec("SHEL.XLON"), targetWeight: 0.3 },
        { securityId: f.sec("PETR4.BVMF"), targetWeight: 0.2 },
      ],
    });
    const fork = unwrap(await duplicateIndex(source.slug, f.bob));
    expect(fork.sourceId).toBe(source.id);
    expect(fork.slug).toBe("the-original-copy");
    expect(await indexRow(fork.id)).toMatchObject({
      ownerId: f.bob,
      forkedFromId: source.id,
      status: "draft",
      visibility: "private",
      publishedAt: null,
      name: "The Original (copy)",
      tagline: "Where it started.",
      thesis: "The original thesis.",
      category: "energy",
      tags: ["origin"],
      startDate: "2023-03-01",
      isExample: false,
      isEditorPick: false,
    });
    const [version] = await loadIndexVersions(fork.id);
    expect(version).toMatchObject({
      version: 1,
      effectiveFrom: "2023-03-01",
      weightingMethod: "custom",
      rebalanceFrequency: "annual",
    });
    expect(
      version.constituents.map((member) => [
        member.securityId,
        member.targetWeight,
        member.rationale,
      ]),
    ).toEqual([
      [f.sec("XOM.XNYS"), 0.5, "Integrated major."],
      [f.sec("SHEL.XLON"), 0.3, null],
      [f.sec("PETR4.BVMF"), 0.2, null],
    ]);
    expect(await getIndexForEdit(fork.slug, f.bob)).toMatchObject({
      forkedFrom: {
        slug: source.slug,
        name: "The Original",
        creator: { username: "alice", displayName: "Alice" },
      },
    });
    expect(await getIndexDetail(fork.slug, { id: f.alice })).toBeNull();

    // The fork can be published and keeps its attribution.
    unwrap(await publishIndex(f.bob, { id: fork.id, visibility: "public" }));
    const detail = await getIndexDetail(fork.slug, null);
    expect(detail?.forkedFrom).toMatchObject({ slug: source.slug });
    expect(detail?.badges).toContain("forked");
    expect((await getIndexDetail(source.slug, null))?.counts.forks).toBe(1);

    // Deleting the source leaves the fork intact and clears the link.
    unwrap(await deleteIndex(f.alice, { id: source.id }));
    expect(await indexRow(fork.id)).toMatchObject({
      forkedFromId: null,
      status: "published",
      name: "The Original (copy)",
    });
    const orphan = await getIndexDetail(fork.slug, null);
    expect(orphan).toMatchObject({ forkedFrom: null, hasTrackRecord: true });
    expect(orphan?.constituents).toHaveLength(3);
  });

  it("drops companies that can no longer be selected and rescales the rest", async () => {
    const source = await createPublished(f, f.alice, {
      name: "With A Delisting",
      weightingMethod: "custom",
      constituents: members(f, ["AAPL.XNAS", "MSFT.XNAS", "JPM.XNYS"], [0.5, 0.25, 0.25]),
    });
    await db
      .update(securities)
      .set({ isActive: false })
      .where(eq(securities.id, f.sec("JPM.XNYS")));
    try {
      const fork = unwrap(await duplicateIndex(source.slug, f.carol));
      const [version] = await loadIndexVersions(fork.id);
      expect(version.constituents.map((member) => member.securityId)).toEqual(
        ["AAPL.XNAS", "MSFT.XNAS"].map(f.sec),
      );
      expect(total(version.constituents.map((member) => member.targetWeight))).toBeCloseTo(1, 12);
      expect(version.constituents[0].targetWeight).toBeCloseTo(2 / 3, 12);
    } finally {
      await db
        .update(securities)
        .set({ isActive: true })
        .where(eq(securities.id, f.sec("JPM.XNYS")));
    }
  });

  it("only lets the owner duplicate a private index or a draft", async () => {
    const hidden = await createPublished(
      f,
      f.alice,
      { name: "Private Source" },
      { visibility: "private" },
    );
    const draft = await createDraft(f, f.alice, { name: "Draft Source" });
    for (const source of [hidden, draft]) {
      expect(await duplicateIndex(source.slug, f.bob)).toMatchObject({
        ok: false,
        code: "not_found",
      });
      expect(unwrap(await duplicateIndex(source.slug, f.alice)).sourceId).toBe(source.id);
    }
    expect(await duplicateIndex("no-such-index", f.bob)).toMatchObject({
      ok: false,
      code: "not_found",
    });
    expect(await duplicateIndex("Not A Slug!", f.bob)).toMatchObject({
      ok: false,
      code: "not_found",
    });
  });
});
