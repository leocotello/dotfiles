import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { and, asc, count, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  exampleIndexFileSchema,
  exchangesFileSchema,
  type SecurityRecord,
} from "@/data/seed/schema";
import { findDemoUser } from "@/lib/auth/demo";
import {
  comments,
  db,
  indexFollows,
  indexSaves,
  indexStats,
  indexValues,
  indices,
  users,
  type Database,
} from "@/lib/db";
import { prepareDefaultTestDb } from "@/lib/db/testing";
import { getIndexDetail } from "@/lib/indices";
import { getCollection, getUnreadNotificationCount } from "@/lib/social";

import {
  containsBannedPhrase,
  countRows,
  DEMO_STATE,
  loadSeedData,
  mergeSecurityRecords,
  parseSeedFile,
  runSeed,
  SeedFileError,
  type SecuritySource,
  type SeedReport,
} from ".";

const data = loadSeedData();
const slugs = data.indices.map((file) => file.data.slug);

let first: SeedReport;
let second: SeedReport;
let countsAfterFirst: Record<string, number>;
let countsAfterSecond: Record<string, number>;
let seededAt: Date;
let database: Database;

beforeAll(async () => {
  database = await prepareDefaultTestDb();
  seededAt = new Date();
  first = await runSeed({ db: database, data });
  countsAfterFirst = await countRows(database);
  second = await runSeed({ db: database, data });
  countsAfterSecond = await countRows(database);
}, 300_000);

async function userId(username: string): Promise<string> {
  const [row] = await db.select({ id: users.id }).from(users).where(eq(users.username, username));
  return row.id;
}

describe("seed files", () => {
  const scratch = mkdtempSync(path.join(tmpdir(), "indexator-seed-files-"));
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));

  it("names the file and the zod issue when a file is invalid", () => {
    writeFileSync(path.join(scratch, "exchanges.json"), JSON.stringify({ exchanges: [] }));
    expect(() => parseSeedFile(scratch, "exchanges.json", exchangesFileSchema)).toThrow(
      SeedFileError,
    );
    expect(() => parseSeedFile(scratch, "exchanges.json", exchangesFileSchema)).toThrow(
      /exchanges\.json[\s\S]*exchanges: Missing exchange XNYS/,
    );
  });

  it("rejects an example whose custom weights do not add up", () => {
    const source = JSON.parse(
      readFileSync(path.join(data.root, "indices", "ai-revolution.json"), "utf8"),
    );
    source.constituents[0].weight += 0.05;
    writeFileSync(path.join(scratch, "broken.json"), JSON.stringify(source));
    expect(() => parseSeedFile(scratch, "broken.json", exampleIndexFileSchema)).toThrow(
      /broken\.json[\s\S]*constituents: Custom weights must total 1/,
    );
  });

  it("merges records by ticker + MIC, preferring high confidence, then the universe file", () => {
    const base: SecurityRecord = {
      ticker: "ABC",
      mic: "XNYS",
      name: "ABC Corp",
      sector: "Industrials",
      industry: "Machinery",
      country: "US",
      currency: "USD",
      sizeTier: "mid",
      description: "Makes machines.",
      foundedYear: 1950,
      listedSince: null,
      aliases: [],
      confidence: "check",
    };
    const sources: SecuritySource[] = [
      {
        file: "indices/a.json",
        kind: "index",
        type: "common",
        record: { ...base, name: "ABC (a)" },
      },
      { file: "universe/u.json", kind: "universe", type: "common", record: base },
      {
        file: "indices/b.json",
        kind: "index",
        type: "common",
        record: { ...base, sizeTier: "large", confidence: "high" },
      },
      { file: "indices/c.json", kind: "index", type: "common", record: { ...base } },
      {
        file: "universe/u.json",
        kind: "universe",
        type: "common",
        record: { ...base, ticker: "XYZ" },
      },
    ];
    const { securities, conflicts } = mergeSecurityRecords(sources);
    expect(securities.map((security) => security.symbol)).toEqual(["ABC.XNYS", "XYZ.XNYS"]);
    expect(securities[0].file).toBe("indices/b.json");
    expect(securities[0].record.sizeTier).toBe("large");
    expect(conflicts.map((conflict) => conflict.kept)).toEqual([
      "universe/u.json",
      "indices/b.json",
      "indices/b.json",
    ]);
    expect(conflicts[0].fields).toEqual(["name"]);
    expect(conflicts[1].fields).toEqual(["sizeTier"]);
  });

  it("keeps the seed's service imports free of Next request APIs (scripts load them outside Next)", () => {
    // `@/lib/auth` re-exports modules that import next/navigation and next/headers, which crash
    // under `tsx --conditions=react-server`; services a script uses must import its leaf modules.
    const roots = ["src/lib/seed", "src/lib/social", "src/lib/indices", "src/lib/market"];
    for (const root of roots) {
      for (const name of readdirSync(root, { recursive: true }) as string[]) {
        if (!name.endsWith(".ts") || name.endsWith(".test.ts") || name.endsWith("actions.ts")) {
          continue;
        }
        const source = readFileSync(path.join(root, name), "utf8");
        expect(source, `${root}/${name}`).not.toMatch(/from "@\/lib\/auth"/);
        expect(source, `${root}/${name}`).not.toMatch(/from "next\/(navigation|headers)"/);
      }
    }
  });

  it("flags advice-like wording in comments", () => {
    expect(containsBannedPhrase("Time to BUY this one")).toBe("buy");
    expect(containsBannedPhrase("It will   outperform")).toBe("will outperform");
    expect(containsBannedPhrase("A bestseller with buyback history")).toBeNull();
  });
});

describe("runSeed", () => {
  it("is idempotent: a second run inserts nothing and leaves every table's row count unchanged", () => {
    expect(countsAfterSecond).toEqual(countsAfterFirst);
    expect(second.inserted).toEqual({ exchanges: 0, securities: 0, benchmarks: 0, accounts: 0 });
    expect(second.examples.created).toEqual([]);
    expect(second.examples.existing.sort()).toEqual([...slugs].sort());
    expect(first.examples.created.sort()).toEqual([...slugs].sort());
    expect(countsAfterFirst.securities).toBe(first.distinctSecurities);
    expect(countsAfterFirst.indices).toBe(slugs.length + 2);
  });

  it("publishes every example now, visible to guests, with values from 1000 and full weights", async () => {
    for (const slug of slugs) {
      const detail = await getIndexDetail(slug, null);
      expect(detail, slug).not.toBeNull();
      if (!detail) continue;
      expect(detail.status).toBe("published");
      expect(detail.visibility).toBe("public");
      expect(detail.isExample).toBe(true);
      expect(detail.hasTrackRecord, slug).toBe(true);
      expect(detail.publishedAt!.getTime()).toBeGreaterThanOrEqual(seededAt.getTime() - 1000);

      const weightTotal = detail.constituents.reduce((sum, row) => sum + row.targetWeight, 0);
      expect(weightTotal, slug).toBeCloseTo(1, 9);

      const [stats] = await db.select().from(indexStats).where(eq(indexStats.indexId, detail.id));
      expect(stats, slug).toBeDefined();
      const [start] = await db
        .select()
        .from(indexValues)
        .where(eq(indexValues.indexId, detail.id))
        .orderBy(asc(indexValues.date))
        .limit(1);
      expect(start.date).toBe(stats.effectiveStart);
      expect(start.pr).toBeCloseTo(1000, 9);
      expect(start.tr).toBeCloseTo(1000, 9);
      expect(start.isBacktest).toBe(true);
    }
    const picks = data.indices.filter((file) => file.data.editorPick).map((file) => file.data.slug);
    const stored = await db
      .select({ slug: indices.slug })
      .from(indices)
      .where(eq(indices.isEditorPick, true));
    expect(stored.map((row) => row.slug).sort()).toEqual(picks.sort());
  });

  it("creates sample accounts without a usable password, and the demo login finds the demo account", async () => {
    const rows = await db.select().from(users);
    expect(rows).toHaveLength(data.users.length);
    for (const row of rows) {
      expect(row.isSample).toBe(true);
      expect(row.passwordHash).toBeNull();
      expect(row.onboardedAt).not.toBeNull();
      expect(row.isEditorial).toBe(row.username === "indexator");
    }
    const demo = await findDemoUser();
    expect(demo?.id).toBe(await userId("demo"));
  });

  it("keeps the demo account's private index, draft and collection away from guests and other users", async () => {
    const demo = await userId("demo");
    const other = await userId("marina_alves");
    const { privateIndexSlug, privateIndexId, draftId, privateCollectionId } = first.demo;

    const [draft] = await db.select().from(indices).where(eq(indices.id, draftId));
    expect(draft.status).toBe("draft");
    const [own] = await db.select().from(indices).where(eq(indices.id, privateIndexId));
    expect(own).toMatchObject({ status: "published", visibility: "private" });

    for (const slug of [privateIndexSlug, draft.slug]) {
      expect(await getIndexDetail(slug, null)).toBeNull();
      expect(await getIndexDetail(slug, { id: other })).toBeNull();
      expect(await getIndexDetail(slug, { id: demo })).not.toBeNull();
    }
    const basket = await getIndexDetail(privateIndexSlug, { id: demo });
    expect(basket?.constituents).toHaveLength(DEMO_STATE.privateIndex.symbols.length);
    expect(basket?.hasTrackRecord).toBe(true);

    expect(await getCollection(privateCollectionId, null)).toBeNull();
    expect(await getCollection(privateCollectionId, { id: other })).toBeNull();
    const collection = await getCollection(privateCollectionId, { id: demo });
    expect(collection?.isPublic).toBe(false);
    expect(collection?.items).toHaveLength(DEMO_STATE.privateCollection.slugs.length);
  });

  it("gives the demo account its follows, saves and only a few unread notifications", async () => {
    const demo = await userId("demo");
    const [follows] = await db
      .select({ n: count() })
      .from(indexFollows)
      .where(eq(indexFollows.userId, demo));
    const [saves] = await db
      .select({ n: count() })
      .from(indexSaves)
      .where(eq(indexSaves.userId, demo));
    expect(follows.n).toBe(4);
    expect(saves.n).toBe(3);
    const unread = await getUnreadNotificationCount(demo);
    expect(unread).toBeGreaterThanOrEqual(3);
    expect(unread).toBeLessThanOrEqual(4);
  });

  it("writes 2–5 neutral comments on every example and no advice-like wording anywhere", async () => {
    const all = await db.select().from(comments).where(isNull(comments.deletedAt));
    for (const row of all) expect(containsBannedPhrase(row.body), row.body).toBeNull();
    for (const slug of slugs) {
      const [index] = await db
        .select({ id: indices.id })
        .from(indices)
        .where(eq(indices.slug, slug));
      const [row] = await db
        .select({ n: count() })
        .from(comments)
        .where(and(eq(comments.indexId, index.id), isNull(comments.deletedAt)));
      expect(row.n, slug).toBeGreaterThanOrEqual(2);
      expect(row.n, slug).toBeLessThanOrEqual(5);
    }
  });
});
