/**
 * Zod schemas for the seed files in `src/data/seed/`. Whatever loads a seed file must parse it
 * with these first: they are the contract between the people writing reference data and the code
 * that inserts it, and they enforce the product's integrity rules on the example content
 * (weights add up, cited evidence is present where the index's rule demands it).
 *
 * Files:
 *   exchanges.json           → `exchangesFileSchema`
 *   benchmarks.json          → `benchmarksFileSchema`
 *   sample-users.json        → `sampleUsersFileSchema`
 *   universe/<region>.json   → `universeFileSchema`
 *   indices/<slug>.json      → `exampleIndexFileSchema`
 */

import { z } from "zod";

import { SIZE_TIERS } from "@/lib/db/schema/market";
import {
  BENCHMARKS,
  BENCHMARK_IDS,
  CATEGORY_SLUGS,
  COUNTRY_CODES,
  ETF_INDUSTRY,
  ETF_SECTOR,
  EXCHANGES,
  MAX_CONSTITUENTS,
  MICS,
  MIN_CONSTITUENTS,
  SAMPLE_ACCOUNTS,
  SAMPLE_BIO_PREFIX,
  SAMPLE_USERNAMES,
  SECTORS,
  TRADING_CURRENCIES,
  benchmarkIdSchema,
  bioSchema,
  categorySlugSchema,
  displayNameSchema,
  eligibilitySchema,
  evidenceSchema,
  indexColorSchema,
  indexCurrencySchema,
  indexIconSchema,
  indexNameSchema,
  isoDateSchema,
  rationaleSchema,
  rebalanceFrequencySchema,
  slugSchema,
  taglineSchema,
  tagsSchema,
  thesisSchema,
  toSymbol,
  usernameSchema,
  weightingMethodSchema,
} from "@/lib/domain";
import type { SecurityType } from "@/lib/market/types";

/** Seed descriptions aim for ≤ 140 characters; anything beyond this cap is rejected. */
export const SECURITY_DESCRIPTION_MAX = 200;

/** Custom seed weights must add up to 1 within this margin; `resolveSeedWeights` removes the rest. */
export const SEED_WEIGHT_SUM_TOLERANCE = 0.001;

const TICKER_PATTERN = /^[A-Z0-9][A-Z0-9 .&-]*$/;

const tickerSchema = z
  .string()
  .min(1)
  .max(20)
  .regex(TICKER_PATTERN, "Tickers are upper-case letters, digits, spaces, dots, & or hyphens.");

const micSchema = z.enum(MICS);

function duplicates(keys: string[]): string[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const key of keys) {
    if (seen.has(key)) repeated.add(key);
    seen.add(key);
  }
  return [...repeated];
}

/* ---------------------------------- securities --------------------------------- */

/** One listed security together with the reference facts of the company behind it. */
export const securityRecordSchema = z.object({
  /** As shown on that exchange: `AAPL`, `PETR4`, `SHEL`, `7203`, `0700`, `005930`. */
  ticker: tickerSchema,
  mic: micSchema,
  name: z.string().trim().min(1).max(120),
  sector: z.enum(SECTORS),
  industry: z.string().trim().min(1).max(80),
  /** ISO-2 headquarters country. */
  country: z.enum(COUNTRY_CODES),
  /** Trading currency on that exchange (LSE → `GBP`). */
  currency: z.enum(TRADING_CURRENCIES),
  sizeTier: z.enum(SIZE_TIERS),
  /** One factual sentence. */
  description: z.string().trim().min(1).max(SECURITY_DESCRIPTION_MAX),
  foundedYear: z.number().int().min(1300).max(2100).nullable(),
  /** First trading day; only given for listings on or after 2018-01-01. */
  listedSince: isoDateSchema.nullable(),
  aliases: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  /** `check` = a fact in this record should be re-verified before it is relied on. */
  confidence: z.enum(["high", "check"]),
});

export type SecurityRecord = z.infer<typeof securityRecordSchema>;

/** The canonical `TICKER.MIC` symbol of a seed record (the key to de-duplicate on across files). */
export function securityRecordSymbol(record: Pick<SecurityRecord, "ticker" | "mic">): string {
  return toSymbol(record.ticker, record.mic);
}

/* ----------------------------------- universe ---------------------------------- */

export const universeFileSchema = z
  .object({
    region: z.string().trim().min(1),
    asOf: isoDateSchema,
    securities: z.array(securityRecordSchema).min(1),
  })
  .superRefine((file, ctx) => {
    for (const symbol of duplicates(file.securities.map(securityRecordSymbol))) {
      ctx.addIssue({
        code: "custom",
        path: ["securities"],
        message: `Duplicate security ${symbol}`,
      });
    }
  });

export type UniverseFile = z.infer<typeof universeFileSchema>;

/* -------------------------------- example indices ------------------------------ */

export const seedConstituentSchema = z
  .object({
    ticker: tickerSchema,
    mic: micSchema,
    /** Fraction (0.12 = 12%). Required for `custom` weighting only; ignored otherwise. */
    weight: z.number().gt(0).max(1).nullable().default(null),
    /** One factual sentence on why the company fits the theme. */
    rationale: rationaleSchema.pipe(z.string().min(1)),
    /** Cited source for a biographical / demographic claim; `null` when no such claim is made. */
    evidence: evidenceSchema.nullable().default(null),
    /** Full record, so an index file can be loaded even if no universe file lists the security. */
    security: securityRecordSchema,
  })
  .superRefine((constituent, ctx) => {
    if (
      constituent.security.ticker !== constituent.ticker ||
      constituent.security.mic !== constituent.mic
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["security"],
        message: `security is ${constituent.security.ticker}.${constituent.security.mic}, expected ${constituent.ticker}.${constituent.mic}`,
      });
    }
  });

export type SeedConstituent = z.infer<typeof seedConstituentSchema>;

export const exampleIndexFileSchema = z
  .object({
    slug: slugSchema,
    name: indexNameSchema,
    tagline: taglineSchema.pipe(z.string().min(1)),
    /** Two or three paragraphs separated by a blank line. */
    thesis: thesisSchema.pipe(z.string().min(1)),
    category: categorySlugSchema,
    tags: tagsSchema,
    icon: indexIconSchema,
    color: indexColorSchema,
    /** Username of the sample account that owns the index. */
    creator: z.enum(SAMPLE_USERNAMES),
    editorPick: z.boolean(),
    weightingMethod: weightingMethodSchema,
    rebalanceFrequency: rebalanceFrequencySchema,
    currency: indexCurrencySchema,
    benchmark: benchmarkIdSchema,
    /** Requested backtest start. */
    startDate: isoDateSchema,
    eligibility: eligibilitySchema,
    constituents: z.array(seedConstituentSchema).min(MIN_CONSTITUENTS).max(MAX_CONSTITUENTS),
  })
  .superRefine((file, ctx) => {
    const symbols = file.constituents.map(securityRecordSymbol);
    for (const symbol of duplicates(symbols)) {
      ctx.addIssue({
        code: "custom",
        path: ["constituents"],
        message: `Duplicate constituent ${symbol}`,
      });
    }

    if (file.weightingMethod === "custom") {
      const missing = file.constituents.filter((constituent) => constituent.weight === null);
      if (missing.length > 0) {
        ctx.addIssue({
          code: "custom",
          path: ["constituents"],
          message: `Custom weighting needs a weight for every constituent; missing for ${missing
            .map(securityRecordSymbol)
            .join(", ")}`,
        });
      } else {
        const total = file.constituents.reduce((sum, c) => sum + (c.weight ?? 0), 0);
        if (Math.abs(total - 1) > SEED_WEIGHT_SUM_TOLERANCE) {
          ctx.addIssue({
            code: "custom",
            path: ["constituents"],
            message: `Custom weights must total 1 (100%), got ${total.toFixed(6)}`,
          });
        }
      }
    }

    if (file.eligibility.evidenceRequired) {
      const unsupported = file.constituents.filter((constituent) => constituent.evidence === null);
      if (unsupported.length > 0) {
        ctx.addIssue({
          code: "custom",
          path: ["constituents"],
          message: `This index requires cited evidence for every constituent; missing for ${unsupported
            .map(securityRecordSymbol)
            .join(", ")}`,
        });
      }
    }

    if (file.startDate > file.eligibility.asOf) {
      ctx.addIssue({
        code: "custom",
        path: ["startDate"],
        message: "startDate is after eligibility.asOf",
      });
    }
  });

export type ExampleIndexFile = z.infer<typeof exampleIndexFileSchema>;

/**
 * Target weights to store for an example index, in constituent order and summing to exactly 1:
 * the given weights (rescaled to remove rounding residue) for `custom`, and 1/n otherwise
 * (for `market_cap` the engine recomputes the real weights at every rebalance).
 */
export function resolveSeedWeights(
  file: Pick<ExampleIndexFile, "weightingMethod" | "constituents">,
): number[] {
  const count = file.constituents.length;
  if (file.weightingMethod !== "custom") return file.constituents.map(() => 1 / count);
  const total = file.constituents.reduce((sum, constituent) => sum + (constituent.weight ?? 0), 0);
  return file.constituents.map((constituent) => (constituent.weight ?? 0) / total);
}

/* ----------------------------------- exchanges --------------------------------- */

/** One row of the `exchanges` table. */
export const exchangeSeedSchema = z.object({
  mic: micSchema,
  code: z.string().trim().min(1).max(12),
  name: z.string().trim().min(1).max(80),
  country: z.enum(COUNTRY_CODES),
  currency: z.enum(TRADING_CURRENCIES),
  timezone: z.string().trim().min(1),
});

export type ExchangeSeed = z.infer<typeof exchangeSeedSchema>;

export const exchangesFileSchema = z
  .object({ exchanges: z.array(exchangeSeedSchema) })
  .superRefine((file, ctx) => {
    const listed = file.exchanges.map((exchange) => exchange.mic);
    for (const mic of duplicates(listed)) {
      ctx.addIssue({ code: "custom", path: ["exchanges"], message: `Duplicate exchange ${mic}` });
    }
    for (const exchange of EXCHANGES) {
      if (!listed.includes(exchange.mic)) {
        ctx.addIssue({
          code: "custom",
          path: ["exchanges"],
          message: `Missing exchange ${exchange.mic}`,
        });
      }
    }
  });

export type ExchangesFile = z.infer<typeof exchangesFileSchema>;

/* ---------------------------------- benchmarks --------------------------------- */

export const benchmarkSeedSchema = z
  .object({
    id: benchmarkIdSchema,
    /** Name of the market index, used descriptively only. */
    name: z.string().trim().min(1).max(80),
    shortName: z.string().trim().min(1).max(24),
    /** One factual sentence about what the index covers. */
    description: z.string().trim().min(1).max(SECURITY_DESCRIPTION_MAX),
    /** Coverage label, e.g. "United States". */
    region: z.string().trim().min(1).max(40),
    sortOrder: z.number().int().min(0),
    /** The ETF whose prices stand in for the index; inserted as a security of type `etf`. */
    proxy: securityRecordSchema,
  })
  .superRefine((benchmark, ctx) => {
    const definition = BENCHMARKS.find((candidate) => candidate.id === benchmark.id);
    if (
      definition &&
      (definition.proxyTicker !== benchmark.proxy.ticker ||
        definition.proxyMic !== benchmark.proxy.mic)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["proxy"],
        message: `Proxy of ${benchmark.id} must be ${definition.proxyTicker}.${definition.proxyMic}`,
      });
    }
    if (benchmark.proxy.sector !== ETF_SECTOR || benchmark.proxy.industry !== ETF_INDUSTRY) {
      ctx.addIssue({
        code: "custom",
        path: ["proxy"],
        message: `ETF proxies use sector "${ETF_SECTOR}" and industry "${ETF_INDUSTRY}"`,
      });
    }
  });

export type BenchmarkSeed = z.infer<typeof benchmarkSeedSchema>;

/** Security type every benchmark proxy is stored with. */
export const BENCHMARK_PROXY_TYPE: SecurityType = "etf";

export const benchmarksFileSchema = z
  .object({
    asOf: isoDateSchema,
    benchmarks: z.array(benchmarkSeedSchema),
  })
  .superRefine((file, ctx) => {
    const listed = file.benchmarks.map((benchmark) => benchmark.id);
    for (const id of duplicates(listed)) {
      ctx.addIssue({ code: "custom", path: ["benchmarks"], message: `Duplicate benchmark ${id}` });
    }
    for (const id of BENCHMARK_IDS) {
      if (!listed.includes(id)) {
        ctx.addIssue({ code: "custom", path: ["benchmarks"], message: `Missing benchmark ${id}` });
      }
    }
  });

export type BenchmarksFile = z.infer<typeof benchmarksFileSchema>;

/* --------------------------------- sample users -------------------------------- */

export const sampleUserSeedSchema = z
  .object({
    username: usernameSchema.pipe(z.enum(SAMPLE_USERNAMES)),
    displayName: displayNameSchema,
    bio: bioSchema.pipe(z.string().min(1)),
    avatarColor: indexColorSchema,
    interests: z.array(z.enum(CATEGORY_SLUGS)).min(1),
    /** `true` only for the official Indexator account; every other seeded account is a sample profile. */
    isEditorial: z.boolean(),
  })
  .superRefine((user, ctx) => {
    const account = SAMPLE_ACCOUNTS.find((candidate) => candidate.username === user.username);
    if (account && account.displayName !== user.displayName) {
      ctx.addIssue({
        code: "custom",
        path: ["displayName"],
        message: `Display name of ${user.username} must be "${account.displayName}"`,
      });
    }
    if (account && account.isEditorial !== user.isEditorial) {
      ctx.addIssue({
        code: "custom",
        path: ["isEditorial"],
        message: `isEditorial of ${user.username} must be ${account.isEditorial}`,
      });
    }
    if (!user.isEditorial && !user.bio.startsWith(SAMPLE_BIO_PREFIX)) {
      ctx.addIssue({
        code: "custom",
        path: ["bio"],
        message: `A sample profile's bio must start with "${SAMPLE_BIO_PREFIX}"`,
      });
    }
  });

export type SampleUserSeed = z.infer<typeof sampleUserSeedSchema>;

export const sampleUsersFileSchema = z
  .object({ users: z.array(sampleUserSeedSchema) })
  .superRefine((file, ctx) => {
    const listed = file.users.map((user) => user.username);
    for (const username of duplicates(listed)) {
      ctx.addIssue({ code: "custom", path: ["users"], message: `Duplicate user ${username}` });
    }
    for (const username of SAMPLE_USERNAMES) {
      if (!listed.includes(username)) {
        ctx.addIssue({ code: "custom", path: ["users"], message: `Missing user ${username}` });
      }
    }
  });

export type SampleUsersFile = z.infer<typeof sampleUsersFileSchema>;
