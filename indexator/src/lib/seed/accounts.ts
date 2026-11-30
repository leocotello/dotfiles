/**
 * The sample accounts of `sample-users.json`. Every one is flagged `isSample` (the official
 * "indexator" account is also `isEditorial`), is onboarded, and has no password, so nobody can sign
 * in to it with a password. The shared "demo" account is reached only through `demoSignInAction`,
 * which looks it up by `DEMO_USERNAME` and `isSample` (see `src/lib/auth/demo.ts`).
 */

import { inArray } from "drizzle-orm";

import type { SampleUserSeed } from "@/data/seed/schema";
import { users, type Database } from "@/lib/db";
import { sampleAccountEmail } from "@/lib/domain/sample-accounts";

import type { AccountIds } from "./types";

export interface AccountSeedReport {
  created: number;
  ids: AccountIds;
}

/**
 * Inserts the sample accounts that do not exist yet (natural key: username). Throws when a
 * username is already taken by an account that is not a sample account, so a real user is never
 * mistaken for (or overwritten by) a sample profile.
 */
export async function seedAccounts(
  db: Database,
  seeds: readonly SampleUserSeed[],
  now: Date,
): Promise<AccountSeedReport> {
  const inserted = await db
    .insert(users)
    .values(
      seeds.map((seed) => ({
        email: sampleAccountEmail(seed.username),
        username: seed.username,
        displayName: seed.displayName,
        bio: seed.bio,
        avatarColor: seed.avatarColor,
        interests: seed.interests,
        isSample: true,
        isEditorial: seed.isEditorial,
        passwordHash: null,
        onboardedAt: now,
        createdAt: now,
        updatedAt: now,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: users.id });

  const rows = await db
    .select({ id: users.id, username: users.username, isSample: users.isSample })
    .from(users)
    .where(
      inArray(
        users.username,
        seeds.map((seed) => seed.username),
      ),
    );
  const notSample = rows.filter((row) => !row.isSample).map((row) => row.username);
  if (notSample.length > 0) {
    throw new Error(
      `[seed] These usernames belong to real accounts, not sample accounts: ${notSample.join(", ")}.`,
    );
  }
  const ids = new Map(rows.map((row) => [row.username, row.id]));
  const missing = seeds.filter((seed) => !ids.has(seed.username)).map((seed) => seed.username);
  if (missing.length > 0) {
    throw new Error(
      `[seed] Could not create sample accounts ${missing.join(", ")} (is the e-mail address taken?).`,
    );
  }
  return { created: inserted.length, ids };
}
