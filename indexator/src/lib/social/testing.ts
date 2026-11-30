/**
 * Test fixtures for the social services (unit tests only): the index fixtures of
 * `@/lib/indices/testing` plus a fourth user with a private profile, and shortcuts to read
 * notification rows.
 */

import { and, eq } from "drizzle-orm";

import { db, notifications, users } from "@/lib/db";
import type { NotificationType } from "@/lib/domain/notifications";
import type { StoredUserPreferences } from "@/lib/domain/preferences";
import { seedIndexFixtures, type IndexFixtures } from "@/lib/indices/testing";

export interface SocialFixtures extends IndexFixtures {
  /** A user whose profile is private. */
  dave: string;
}

export async function seedSocialFixtures(): Promise<SocialFixtures> {
  const fixtures = await seedIndexFixtures();
  const [row] = await db
    .insert(users)
    .values({
      email: "dave@test.example",
      username: "dave",
      displayName: "Dave Private",
      isPrivate: true,
    })
    .returning({ id: users.id });
  return { ...fixtures, dave: row.id };
}

/** Notification rows of a recipient, optionally of one type. */
export function notificationsOf(userId: string, type?: NotificationType) {
  return db
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId, userId), type ? eq(notifications.type, type) : undefined));
}

export async function setPreferences(userId: string, preferences: StoredUserPreferences) {
  await db.update(users).set({ preferences }).where(eq(users.id, userId));
}
