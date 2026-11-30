/**
 * Reads and validates the seed files in `src/data/seed/` with the schemas of
 * `src/data/seed/schema.ts`. Nothing is written; an invalid file throws a `SeedFileError` that
 * names the file and every zod issue, so a broken seed never half-loads.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import type { z } from "zod";

import {
  benchmarksFileSchema,
  exampleIndexFileSchema,
  exchangesFileSchema,
  sampleUsersFileSchema,
  universeFileSchema,
  type BenchmarkSeed,
  type ExampleIndexFile,
  type ExchangeSeed,
  type SampleUserSeed,
  type UniverseFile,
} from "@/data/seed/schema";

/** Where the seed files live when no other directory is given (relative to the app root). */
export const DEFAULT_SEED_DIR = path.join("src", "data", "seed");

/** A parsed seed file together with its path relative to the seed directory. */
export interface SeedFile<T> {
  file: string;
  data: T;
}

/** Every seed file, parsed. File lists are sorted by name so a run is deterministic. */
export interface SeedData {
  root: string;
  exchanges: ExchangeSeed[];
  benchmarks: BenchmarkSeed[];
  users: SampleUserSeed[];
  universe: SeedFile<UniverseFile>[];
  indices: SeedFile<ExampleIndexFile>[];
}

/** A seed file that could not be read, was not JSON, or failed its schema. */
export class SeedFileError extends Error {
  constructor(
    readonly file: string,
    readonly issues: string[],
  ) {
    super(`Invalid seed file ${file}:\n${issues.map((issue) => `  - ${issue}`).join("\n")}`);
    this.name = "SeedFileError";
  }
}

function formatIssue(issue: z.core.$ZodIssue): string {
  const where = issue.path.length > 0 ? issue.path.map(String).join(".") : "(root)";
  return `${where}: ${issue.message}`;
}

/** Reads one JSON file and parses it with `schema`; throws `SeedFileError` on any problem. */
export function parseSeedFile<S extends z.ZodType>(
  root: string,
  file: string,
  schema: S,
): z.output<S> {
  const absolute = path.join(root, file);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(absolute, "utf8"));
  } catch (error) {
    throw new SeedFileError(absolute, [error instanceof Error ? error.message : String(error)]);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new SeedFileError(absolute, parsed.error.issues.map(formatIssue));
  return parsed.data;
}

function jsonFilesIn(root: string, directory: string): string[] {
  return readdirSync(path.join(root, directory))
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => path.join(directory, name));
}

/**
 * Loads every seed file under `root` (default `src/data/seed` of the working directory).
 * Throws on the first invalid file, naming it.
 */
export function loadSeedData(root: string = path.resolve(DEFAULT_SEED_DIR)): SeedData {
  const exchanges = parseSeedFile(root, "exchanges.json", exchangesFileSchema).exchanges;
  const benchmarks = parseSeedFile(root, "benchmarks.json", benchmarksFileSchema).benchmarks;
  const users = parseSeedFile(root, "sample-users.json", sampleUsersFileSchema).users;
  const universe = jsonFilesIn(root, "universe").map((file) => ({
    file,
    data: parseSeedFile(root, file, universeFileSchema),
  }));
  const indices = jsonFilesIn(root, "indices").map((file) => ({
    file,
    data: parseSeedFile(root, file, exampleIndexFileSchema),
  }));

  const slugs = new Map<string, string>();
  for (const { file, data } of indices) {
    const other = slugs.get(data.slug);
    if (other) throw new SeedFileError(file, [`slug: "${data.slug}" is also used by ${other}`]);
    slugs.set(data.slug, file);
  }
  return { root, exchanges, benchmarks, users, universe, indices };
}
