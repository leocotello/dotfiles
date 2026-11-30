/**
 * Test fixtures for the index services: a small security universe, a benchmark and three users in
 * the test database, plus shortcuts to create drafts and published indices. Unit tests only.
 */

import { db, users } from "@/lib/db";
import { prepareDefaultTestDb } from "@/lib/db/testing";
import { seedBenchmark, seedSecurities, type SeedSecurity } from "@/lib/market/testing";

import { publishIndex, saveDraft } from "./mutations";
import type { IndexDraftInput } from "./schemas";
import type { MutationResult } from "./types";

const US = { country: "US", currency: "USD" } as const;

export const TEST_SECURITIES: SeedSecurity[] = [
  { ticker: "AAPL", mic: "XNAS", name: "Apple", sector: "Technology", sizeTier: "mega", ...US },
  { ticker: "MSFT", mic: "XNAS", name: "Microsoft", sector: "Technology", sizeTier: "mega", ...US },
  { ticker: "NVDA", mic: "XNAS", name: "Nvidia", sector: "Technology", sizeTier: "mega", ...US },
  {
    ticker: "JPM",
    mic: "XNYS",
    name: "JPMorgan Chase",
    sector: "Financials",
    sizeTier: "mega",
    ...US,
  },
  { ticker: "XOM", mic: "XNYS", name: "Exxon Mobil", sector: "Energy", sizeTier: "mega", ...US },
  {
    ticker: "ASML",
    mic: "XAMS",
    name: "ASML Holding",
    sector: "Technology",
    country: "NL",
    currency: "EUR",
    sizeTier: "mega",
  },
  {
    ticker: "SHEL",
    mic: "XLON",
    name: "Shell",
    sector: "Energy",
    country: "GB",
    currency: "GBP",
    sizeTier: "mega",
  },
  {
    ticker: "PETR4",
    mic: "BVMF",
    name: "Petrobras",
    sector: "Energy",
    country: "BR",
    currency: "BRL",
    sizeTier: "large",
  },
  {
    ticker: "ITUB4",
    mic: "BVMF",
    name: "Itaú Unibanco",
    sector: "Financials",
    country: "BR",
    currency: "BRL",
    sizeTier: "large",
  },
  {
    ticker: "NEWCO",
    mic: "XNAS",
    name: "Newly Listed Co",
    sector: "Technology",
    sizeTier: "small",
    listedSince: "2025-06-02",
    ...US,
  },
  {
    ticker: "GONE",
    mic: "XNYS",
    name: "Delisted Industries",
    sector: "Industrials",
    sizeTier: "small",
    isActive: false,
    ...US,
  },
  {
    ticker: "SPY",
    mic: "ARCX",
    name: "SPDR S&P 500 ETF Trust",
    sector: "Financials",
    sizeTier: "mega",
    type: "etf",
    ...US,
  },
];

export interface IndexFixtures {
  alice: string;
  bob: string;
  carol: string;
  /** Security id for a `TICKER.MIC` symbol. */
  sec(symbol: string): string;
}

async function seedUser(username: string): Promise<string> {
  const [row] = await db
    .insert(users)
    .values({
      email: `${username}@test.example`,
      username,
      displayName: username[0].toUpperCase() + username.slice(1),
    })
    .returning({ id: users.id });
  return row.id;
}

/** Migrates the test database and seeds securities, the `sp500` benchmark and three users. */
export async function seedIndexFixtures(): Promise<IndexFixtures> {
  await prepareDefaultTestDb();
  const ids = await seedSecurities(db, TEST_SECURITIES);
  const sec = (symbol: string) => {
    const id = ids.get(symbol);
    if (!id) throw new Error(`Unknown test security ${symbol}`);
    return id;
  };
  await seedBenchmark(db, { id: "sp500", name: "S&P 500", securityId: sec("SPY.ARCX") });
  return {
    alice: await seedUser("alice"),
    bob: await seedUser("bob"),
    carol: await seedUser("carol"),
    sec,
  };
}

/** The value of a successful result; throws with the failure otherwise. */
export function unwrap<T extends object>(result: MutationResult<T>): { ok: true } & T {
  if (!result.ok) {
    throw new Error(`${result.code}: ${result.error} ${JSON.stringify(result.fieldErrors ?? {})}`);
  }
  return result;
}

/** Constituent inputs for symbols, optionally with entered weights. */
export function members(fixtures: IndexFixtures, symbols: string[], weights?: number[]) {
  return symbols.map((symbol, position) => ({
    securityId: fixtures.sec(symbol),
    ...(weights ? { targetWeight: weights[position] } : {}),
  }));
}

export function draftInput(
  fixtures: IndexFixtures,
  overrides: Partial<IndexDraftInput> = {},
): IndexDraftInput {
  return {
    name: "Test Index",
    tagline: "A basket for tests.",
    category: "technology",
    tags: ["test"],
    constituents: members(fixtures, ["AAPL.XNAS", "MSFT.XNAS", "JPM.XNYS"]),
    weightingMethod: "equal",
    rebalanceFrequency: "quarterly",
    startDate: "2024-01-02",
    currency: "USD",
    benchmarkId: "sp500",
    ...overrides,
  };
}

export async function createDraft(
  fixtures: IndexFixtures,
  userId: string,
  overrides: Partial<IndexDraftInput> = {},
): Promise<{ id: string; slug: string }> {
  return unwrap(await saveDraft(userId, draftInput(fixtures, overrides)));
}

export async function createPublished(
  fixtures: IndexFixtures,
  userId: string,
  overrides: Partial<IndexDraftInput> = {},
  publish: { visibility?: "public" | "private"; slug?: string } = {},
): Promise<{ id: string; slug: string }> {
  const draft = await createDraft(fixtures, userId, overrides);
  return unwrap(
    await publishIndex(userId, {
      id: draft.id,
      visibility: publish.visibility ?? "public",
      slug: publish.slug,
    }),
  );
}
