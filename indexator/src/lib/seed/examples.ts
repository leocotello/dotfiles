/**
 * The example indices of `src/data/seed/indices/*.json`, created through the same services a user
 * goes through (`saveDraft` → `publishIndex` as the creator), so every validation, slug check,
 * weight resolution, notification hook and computation runs. `publishedAt` is the moment of
 * seeding: an example's history before that day is a backtest and is labelled as one.
 */

import { and, eq } from "drizzle-orm";

import {
  resolveSeedWeights,
  securityRecordSymbol,
  type ExampleIndexFile,
} from "@/data/seed/schema";
import { indices, type Database } from "@/lib/db";
import { publishIndex, saveDraft, type IndexDraftInput, type MutationResult } from "@/lib/indices";

import type { SeedFile } from "./load";
import { required, type AccountIds, type ExampleIds, type SeedLogger } from "./types";

export interface ExampleSeedReport {
  created: string[];
  existing: string[];
  ids: ExampleIds;
}

/** The value of a successful service result; throws with the file and the failure otherwise. */
export function expectOk<T extends object>(
  result: MutationResult<T>,
  context: string,
): { ok: true } & T {
  if (result.ok) return result;
  const fields = result.fieldErrors ? ` ${JSON.stringify(result.fieldErrors)}` : "";
  throw new Error(`[seed] ${context}: ${result.code}: ${result.error}${fields}`);
}

/** The draft input of an example file. Custom weights are rescaled to sum to exactly 1. */
export function exampleDraftInput(
  file: ExampleIndexFile,
  securityIds: ReadonlyMap<string, string>,
): IndexDraftInput {
  const weights = resolveSeedWeights(file);
  return {
    name: file.name,
    tagline: file.tagline,
    thesis: file.thesis,
    category: file.category,
    tags: file.tags,
    icon: file.icon,
    color: file.color,
    benchmarkId: file.benchmark,
    eligibility: file.eligibility,
    weightingMethod: file.weightingMethod,
    rebalanceFrequency: file.rebalanceFrequency,
    startDate: file.startDate,
    currency: file.currency,
    constituents: file.constituents.map((constituent, position) => ({
      securityId: required(securityIds, securityRecordSymbol(constituent), "security"),
      targetWeight: file.weightingMethod === "custom" ? weights[position] : null,
      rationale: constituent.rationale,
      evidence: constituent.evidence,
    })),
  };
}

/**
 * Creates and publishes every example index that does not exist yet (natural key: slug). A draft
 * left by an interrupted run (same owner and name) is finished instead of duplicated. An existing
 * index at an example's slug that belongs to someone else stops the seed.
 */
export async function seedExampleIndices(
  db: Database,
  files: readonly SeedFile<ExampleIndexFile>[],
  accounts: AccountIds,
  securityIds: ReadonlyMap<string, string>,
  log: SeedLogger,
): Promise<ExampleSeedReport> {
  const created: string[] = [];
  const existing: string[] = [];
  const ids = new Map<string, string>();

  for (const { file, data } of files) {
    const ownerId = required(accounts, data.creator, "sample account");
    const [atSlug] = await db
      .select({ id: indices.id, ownerId: indices.ownerId, status: indices.status })
      .from(indices)
      .where(eq(indices.slug, data.slug))
      .limit(1);
    if (atSlug && (atSlug.ownerId !== ownerId || atSlug.status !== "published")) {
      throw new Error(
        `[seed] ${file}: /i/${data.slug} is already used by another index; remove it or rename the example.`,
      );
    }
    if (atSlug) {
      existing.push(data.slug);
      ids.set(data.slug, atSlug.id);
      continue;
    }

    const [leftover] = await db
      .select({ id: indices.id })
      .from(indices)
      .where(
        and(eq(indices.ownerId, ownerId), eq(indices.name, data.name), eq(indices.status, "draft")),
      )
      .limit(1);
    const input = exampleDraftInput(data, securityIds);
    const draft = expectOk(
      await saveDraft(ownerId, leftover ? { ...input, id: leftover.id } : input),
      `${file} (saveDraft)`,
    );
    await db
      .update(indices)
      .set({ isExample: true, isEditorPick: data.editorPick })
      .where(eq(indices.id, draft.id));
    expectOk(
      await publishIndex(ownerId, { id: draft.id, visibility: "public", slug: data.slug }),
      `${file} (publishIndex)`,
    );
    created.push(data.slug);
    ids.set(data.slug, draft.id);
    log(`[seed] Published example /i/${data.slug} (${data.constituents.length} companies)`);
  }
  return { created, existing, ids };
}
