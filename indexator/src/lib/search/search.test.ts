import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { db, users } from "@/lib/db";
import { createDraft, createPublished, members } from "@/lib/indices/testing";
import { seedSecurities } from "@/lib/market/testing";
import { seedSocialFixtures, type SocialFixtures } from "@/lib/social/testing";

import { foldText } from "./fold";
import { parseSearchParams } from "./schemas";
import { searchAll } from "./search";

let f: SocialFixtures;

beforeAll(async () => {
  vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
  f = await seedSocialFixtures();
  await seedSecurities(db, [
    {
      ticker: "GLE",
      mic: "XPAR",
      name: "Société Générale",
      sector: "Financials",
      country: "FR",
      currency: "EUR",
      sizeTier: "large",
      aliases: ["SocGen"],
    },
    {
      ticker: "APPN",
      mic: "XNAS",
      name: "Pineapple_Holdings 100%",
      sector: "Technology",
      country: "US",
      currency: "USD",
      sizeTier: "small",
    },
  ]);
  await db.insert(users).values([
    { email: "energyfan@test.example", username: "energyfan", displayName: "Énergie Fan" },
    { email: "wonder@test.example", username: "alicewonder", displayName: "Wonder" },
  ]);
  await createPublished(f, f.alice, {
    name: "Energy Transition",
    tagline: "Grid and storage.",
    category: "energy",
    tags: ["renewables"],
    constituents: members(f, ["XOM.XNYS", "SHEL.XLON"]),
  });
  await createPublished(f, f.bob, {
    name: "Clean Energy Leaders",
    category: "energy",
    constituents: members(f, ["XOM.XNYS", "PETR4.BVMF"]),
  });
  await createPublished(f, f.bob, {
    name: "Itaú and friends",
    category: "finance",
    tags: ["brazil"],
  });
  await createPublished(f, f.alice, { name: "Energy Secret" }, { visibility: "private" });
  await createDraft(f, f.alice, { name: "Energy Draft" });
});

afterAll(() => {
  vi.useRealTimers();
});

describe("folding", () => {
  it("removes accents and case", () => {
    expect(foldText("Société Générale ÆØß Itaú")).toBe("societe generale aeoss itau");
  });
});

describe("searchAll", () => {
  it("returns every group, ranked exact → prefix → substring", async () => {
    const results = await searchAll("energy", null);
    expect(results.isSuggestions).toBe(false);
    expect(results.indices.map((item) => item.name)).toEqual([
      "Energy Transition",
      "Clean Energy Leaders",
    ]);
    expect(results.categories.map((item) => item.slug)).toEqual(["energy"]);
    expect(results.categories[0].indexCount).toBe(2);
    expect(results.creators.map((item) => item.username)).toEqual(["energyfan"]);
  });

  it("puts an exact ticker first and prefix before substring", async () => {
    const apple = await searchAll("AAPL", null, { scope: "companies" });
    expect(apple.companies[0]).toMatchObject({
      ticker: "AAPL",
      symbol: "AAPL.XNAS",
      exchange: { code: "NASDAQ" },
    });
    expect(apple.indices).toEqual([]);

    const app = await searchAll("app", null, { scope: "companies" });
    expect(app.companies.map((item) => item.ticker)).toEqual(["APPN", "AAPL"]);
  });

  it("finds companies by the name of their exchange, below name and ticker matches", async () => {
    const tickers = async (query: string) =>
      (await searchAll(query, null, { scope: "companies", limit: 20 })).companies.map(
        (item) => `${item.ticker}.${item.exchange.mic}`,
      );
    // A group name lists every venue of the group; a city or the full name lists that venue.
    const euronext = await tickers("Euronext");
    expect(euronext.length).toBeGreaterThan(0);
    expect(euronext.every((symbol) => /\.(XPAR|XAMS|XBRU|XLIS|XMIL|XDUB|XOSL)$/.test(symbol))).toBe(
      true,
    );
    expect(euronext).toContain("GLE.XPAR");
    expect(euronext).toContain("ASML.XAMS");
    for (const query of ["Paris", "Euronext Paris", "euronext  PARIS"]) {
      const paris = await tickers(query);
      expect(paris, query).toContain("GLE.XPAR");
      expect(
        paris.every((symbol) => symbol.endsWith(".XPAR")),
        query,
      ).toBe(true);
    }
    expect(await tickers("London Stock Exchange")).toContain("SHEL.XLON");
    // Codes and MICs still work, and generic words alone name no exchange.
    expect(await tickers("xpar")).toContain("GLE.XPAR");
    expect(await tickers("stock exchange")).toEqual([]);
    // A real name match outranks the exchange match.
    expect((await tickers("Shell"))[0]).toBe("SHEL.XLON");
  });

  it("is accent- and case-insensitive, also on aliases", async () => {
    expect(
      (await searchAll("SOCIETE generale", null)).companies.map((item) => item.ticker),
    ).toEqual(["GLE"]);
    expect((await searchAll("société", null)).companies.map((item) => item.ticker)).toEqual([
      "GLE",
    ]);
    const alias = await searchAll("socgen", null);
    expect(alias.companies[0]).toMatchObject({ ticker: "GLE", matchedAlias: "SocGen" });
    expect((await searchAll("itau", null)).companies.map((item) => item.ticker)).toEqual(["ITUB4"]);
    expect((await searchAll("itau", null)).indices.map((item) => item.name)).toEqual([
      "Itaú and friends",
    ]);
    expect((await searchAll("energie", null)).creators.map((item) => item.username)).toEqual([
      "energyfan",
    ]);
  });

  it("treats LIKE wildcards as literal characters", async () => {
    for (const q of ["%", "_", "\\", "%%", "a%e"]) {
      const results = await searchAll(q, null);
      expect(results.indices).toEqual([]);
      expect(results.creators).toEqual([]);
    }
    expect((await searchAll("%", null)).companies.map((item) => item.ticker)).toEqual(["APPN"]);
    expect((await searchAll("e_h", null)).companies.map((item) => item.ticker)).toEqual(["APPN"]);
    // As wildcards these would match "Pineapple_Holdings" / "Apple".
    expect((await searchAll("apple%h", null)).companies).toEqual([]);
    expect((await searchAll("app_e", null)).companies).toEqual([]);
  });

  it("only finds indices the viewer may see", async () => {
    const guest = await searchAll("energy", null, { scope: "indices", limit: 20 });
    expect(guest.indices.map((item) => item.name)).not.toContain("Energy Secret");
    expect(guest.indices.map((item) => item.name)).not.toContain("Energy Draft");
    const bob = await searchAll("energy", { id: f.bob }, { scope: "indices", limit: 20 });
    expect(bob.indices.map((item) => item.name)).not.toContain("Energy Secret");
    const alice = await searchAll("energy", { id: f.alice }, { scope: "indices", limit: 20 });
    expect(alice.indices.map((item) => item.name)).toEqual(
      expect.arrayContaining(["Energy Secret", "Energy Draft", "Energy Transition"]),
    );
  });

  it("finds a private profile by its exact username only", async () => {
    expect((await searchAll("dav", null)).creators).toEqual([]);
    expect((await searchAll("Dave Private", null)).creators).toEqual([]);
    const exact = await searchAll("@dave", null);
    expect(exact.creators).toEqual([
      expect.objectContaining({ username: "dave", isPrivate: true, followersCount: null }),
    ]);
  });

  it("ranks an exact username before prefix matches", async () => {
    const results = await searchAll("alice", null, { scope: "creators" });
    expect(results.creators.map((item) => item.username)).toEqual(["alice", "alicewonder"]);
  });

  it("suggests trending indices, popular categories and companies for an empty query", async () => {
    const results = await searchAll("   ", { id: f.bob });
    expect(results.isSuggestions).toBe(true);
    expect(results.indices.length).toBeGreaterThan(0);
    expect(
      results.indices.every((item) => item.visibility === "public" && item.status === "published"),
    ).toBe(true);
    expect(results.categories[0].slug).toBe("energy");
    expect(results.companies[0].ticker).toBe("XOM");
    expect(results.creators).toEqual([]);
  });

  it("respects the limit per group", async () => {
    const results = await searchAll("e", null, { limit: 2 });
    expect(results.companies.length).toBeLessThanOrEqual(2);
    expect(results.indices.length).toBeLessThanOrEqual(2);
    expect(results.categories.length).toBeLessThanOrEqual(2);
  });
});

describe("parseSearchParams", () => {
  it("validates the route's parameters", () => {
    expect(parseSearchParams(new URLSearchParams("q=apple&scope=companies&limit=3"))).toEqual({
      ok: true,
      value: { q: "apple", scope: "companies", limit: 3 },
    });
    expect(parseSearchParams(new URLSearchParams(""))).toEqual({
      ok: true,
      value: { q: "", scope: "all" },
    });
    expect(parseSearchParams(new URLSearchParams("scope=everything")).ok).toBe(false);
    expect(parseSearchParams(new URLSearchParams("limit=500")).ok).toBe(false);
    expect(parseSearchParams({ q: "x".repeat(501) }).ok).toBe(false);
  });
});
