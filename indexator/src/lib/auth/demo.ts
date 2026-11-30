import "server-only";

import { and, eq } from "drizzle-orm";

import { env, type Env } from "@/lib/config/env";
import { db, users, type User } from "@/lib/db";
import { DEMO_USERNAME } from "@/lib/domain/sample-accounts";

/** Whether the one-click demo sign-in may be offered (`ENABLE_DEMO_LOGIN`). Synchronous, no IO. */
export function isDemoLoginEnabled(from: Env = env): boolean {
  return from.ENABLE_DEMO_LOGIN;
}

/** The seeded sample account "demo", or `null` when demo login is off or the seed has not run. */
export async function findDemoUser(): Promise<User | null> {
  if (!isDemoLoginEnabled()) return null;
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.username, DEMO_USERNAME), eq(users.isSample, true)))
    .limit(1);
  return user ?? null;
}
