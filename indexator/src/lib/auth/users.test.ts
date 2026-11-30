import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { db, indices, oauthAccounts, users } from "@/lib/db";
import { prepareDefaultTestDb } from "@/lib/db/testing";
import { CATEGORY_SLUGS } from "@/lib/domain/categories";

import { listLinkedOAuthProviders, signInWithOAuthProfile } from "./oauth";
import { createSession, validateSessionToken } from "./sessions";
import {
  authenticateWithPassword,
  changePassword,
  checkUsernameAvailability,
  completeOnboarding,
  createUser,
  deleteAccount,
  suggestUsername,
  toSessionUser,
  updatePreferences,
  updateProfile,
} from "./users";

beforeAll(() => prepareDefaultTestDb());

async function makeUser(email: string, extra: { username?: string; password?: string } = {}) {
  const result = await createUser({ email, displayName: "Test Person", ...extra });
  if (!result.ok) throw new Error(`${result.field}: ${result.error}`);
  return result.user;
}

describe("createUser", () => {
  it("lower-cases the e-mail, suggests a username and hides secrets", async () => {
    const user = await makeUser("  Mixed.Case@Test.Example ", { password: "first password 1" });
    expect(user.email).toBe("mixed.case@test.example");
    expect(user.username).toMatch(/^test_person\d*$/);
    const session = toSessionUser(user);
    expect(session.hasPassword).toBe(true);
    expect(session.bio).toBeNull();
    expect(session.preferences.theme).toBe("light");
    expect(Object.keys(session)).not.toContain("passwordHash");
  });

  it("refuses a duplicate e-mail (any case) without saying it is registered", async () => {
    await makeUser("dupe@test.example");
    const again = await createUser({ email: "DUPE@test.example", displayName: "Other" });
    expect(again).toMatchObject({ ok: false, field: "email" });
    expect(again.ok === false && again.error).not.toMatch(/already|registered|exists/i);
  });

  it("refuses a duplicate, reserved or malformed username", async () => {
    await makeUser("owner@test.example", { username: "taken_name" });
    expect(
      await createUser({ email: "b@test.example", displayName: "B", username: "Taken_Name" }),
    ).toMatchObject({
      ok: false,
      field: "username",
    });
    expect(
      await createUser({ email: "c@test.example", displayName: "C", username: "admin" }),
    ).toMatchObject({
      ok: false,
      field: "username",
    });
    expect(
      await createUser({ email: "d@test.example", displayName: "D", username: "no spaces" }),
    ).toMatchObject({
      ok: false,
      field: "username",
    });
  });

  it("enforces the password policy", async () => {
    expect(
      await createUser({ email: "weak@test.example", displayName: "W", password: "short" }),
    ).toMatchObject({
      ok: false,
      field: "password",
    });
  });
});

describe("usernames", () => {
  it("suggests unique, valid usernames", async () => {
    const first = await suggestUsername("Zoë Ångström-Smith");
    expect(first).toBe("zoe_angstrom_smith");
    await makeUser("zoe1@test.example", { username: first });
    const second = await suggestUsername("Zoë Ångström-Smith");
    expect(second).not.toBe(first);
    expect(second).toMatch(/^[a-z0-9_]{3,20}$/);
    await makeUser("zoe2@test.example", { username: second });
    const third = await suggestUsername("zoe.angstrom.smith@mail.example");
    expect(new Set([first, second, third]).size).toBe(3);
  });

  it("handles short, reserved and exotic seeds", async () => {
    expect(await suggestUsername("A")).toMatch(/^[a-z0-9_]{3,20}$/);
    expect(await suggestUsername("中文")).toMatch(/^[a-z0-9_]{3,20}$/);
    expect(await suggestUsername("Admin")).not.toBe("admin");
    expect((await suggestUsername("x".repeat(60))).length).toBeLessThanOrEqual(20);
  });

  it("checks availability, ignoring the user's own name", async () => {
    const user = await makeUser("avail@test.example", { username: "avail_me" });
    expect(await checkUsernameAvailability("avail_me")).toMatchObject({ available: false });
    expect(await checkUsernameAvailability("AVAIL_ME", { exceptUserId: user.id })).toMatchObject({
      available: true,
      username: "avail_me",
    });
    expect(await checkUsernameAvailability("free_name_42")).toMatchObject({ available: true });
    expect(await checkUsernameAvailability("x")).toMatchObject({ available: false });
  });
});

describe("credentials", () => {
  it("authenticates only with the right password", async () => {
    await makeUser("login@test.example", { password: "login password 1" });
    expect((await authenticateWithPassword("LOGIN@test.example", "login password 1"))?.email).toBe(
      "login@test.example",
    );
    expect(await authenticateWithPassword("login@test.example", "wrong password 1")).toBeNull();
    expect(await authenticateWithPassword("missing@test.example", "login password 1")).toBeNull();
  });

  it("changes the password, requiring the current one and ending other sessions", async () => {
    const user = await makeUser("change@test.example", { password: "change password 1" });
    const keep = await createSession(user.id);
    const other = await createSession(user.id);
    expect(
      await changePassword(user.id, {
        currentPassword: "nope nope 1",
        newPassword: "next password 2",
      }),
    ).toMatchObject({ ok: false, field: "currentPassword" });
    expect(
      await changePassword(user.id, {
        currentPassword: "change password 1",
        newPassword: "next password 2",
        keepSessionId: keep.session.id,
      }),
    ).toEqual({ ok: true });
    expect(await validateSessionToken(keep.token)).not.toBeNull();
    expect(await validateSessionToken(other.token)).toBeNull();
    expect(await authenticateWithPassword("change@test.example", "next password 2")).not.toBeNull();
  });

  it("lets an OAuth-only account set a first password", async () => {
    const user = await makeUser("nopw@test.example");
    expect(await changePassword(user.id, { newPassword: "first password 9" })).toEqual({
      ok: true,
    });
  });
});

describe("profile, preferences and onboarding", () => {
  it("updates the profile and rejects a taken username", async () => {
    const user = await makeUser("profile@test.example");
    await makeUser("rival@test.example", { username: "rival_name" });
    const base = {
      displayName: "New Name",
      bio: "Hello",
      avatarColor: "sand" as const,
      isPrivate: true,
    };
    expect(await updateProfile(user.id, { ...base, username: "rival_name" })).toMatchObject({
      ok: false,
      field: "username",
    });
    const result = await updateProfile(user.id, { ...base, username: "profile_new" });
    expect(result.ok && toSessionUser(result.user)).toMatchObject({
      displayName: "New Name",
      username: "profile_new",
      bio: "Hello",
      avatarColor: "sand",
      isPrivate: true,
    });
  });

  it("merges preference patches and completes onboarding once", async () => {
    const user = await makeUser("prefs@test.example");
    const prefs = await updatePreferences(user.id, {
      theme: "dark",
      notifications: { index_liked: false },
    });
    expect(prefs?.theme).toBe("dark");
    expect(prefs?.notifications.index_liked).toBe(false);
    expect(prefs?.notifications.new_follower).toBe(true);

    const at = new Date("2026-06-01T00:00:00Z");
    await completeOnboarding(
      user.id,
      [CATEGORY_SLUGS[0], CATEGORY_SLUGS[0], CATEGORY_SLUGS[1]],
      at,
    );
    await completeOnboarding(user.id, [CATEGORY_SLUGS[2]], new Date("2026-07-01T00:00:00Z"));
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row.interests).toEqual([CATEGORY_SLUGS[2]]);
    expect(row.onboardedAt?.toISOString()).toBe(at.toISOString());
  });
});

describe("deleteAccount", () => {
  it("requires the password, cascades, and keeps forks of the user's indices", async () => {
    const owner = await makeUser("leaver@test.example", { password: "leaver password 1" });
    const forker = await makeUser("forker@test.example");
    const [original] = await db
      .insert(indices)
      .values({
        slug: "leaver-original",
        ownerId: owner.id,
        name: "Original",
        category: CATEGORY_SLUGS[0],
        startDate: "2024-01-02",
      })
      .returning();
    const [fork] = await db
      .insert(indices)
      .values({
        slug: "forker-copy",
        ownerId: forker.id,
        name: "Copy",
        category: CATEGORY_SLUGS[0],
        startDate: "2024-01-02",
        forkedFromId: original.id,
      })
      .returning();
    const session = await createSession(owner.id);

    expect(await deleteAccount(owner.id, { password: "wrong password 1" })).toMatchObject({
      ok: false,
    });
    expect(await deleteAccount(owner.id, { password: "leaver password 1" })).toEqual({ ok: true });

    expect(await db.select().from(users).where(eq(users.id, owner.id))).toHaveLength(0);
    expect(await db.select().from(indices).where(eq(indices.id, original.id))).toHaveLength(0);
    const [kept] = await db.select().from(indices).where(eq(indices.id, fork.id));
    expect(kept.forkedFromId).toBeNull();
    expect(await validateSessionToken(session.token)).toBeNull();
  });

  it("asks OAuth-only accounts to type their username", async () => {
    const user = await makeUser("typed@test.example", { username: "typed_user" });
    expect(await deleteAccount(user.id, { confirmation: "someone" })).toMatchObject({
      ok: false,
      field: "confirmation",
    });
    expect(await deleteAccount(user.id, { confirmation: " Typed_User " })).toEqual({ ok: true });
  });
});

describe("shared sample accounts and reserved usernames", () => {
  const base = { displayName: "Demo", bio: "", avatarColor: "sand" as const, isPrivate: false };

  async function makeSample(username: string) {
    const [row] = await db
      .insert(users)
      .values({
        email: `${username}@samples.test.example`,
        username,
        displayName: "Demo",
        isSample: true,
      })
      .returning();
    return row;
  }

  it("keeps the demo account's password, username and existence fixed", async () => {
    const demo = await makeSample("demo");
    const session = await createSession(demo.id);
    expect(toSessionUser(demo).isSample).toBe(true);

    expect(await changePassword(demo.id, { newPassword: "visitor password 1" })).toMatchObject({
      ok: false,
    });
    expect(await deleteAccount(demo.id, { confirmation: "demo" })).toMatchObject({ ok: false });
    expect(await updateProfile(demo.id, { ...base, username: "hijacked" })).toMatchObject({
      ok: false,
      field: "username",
    });

    const [row] = await db.select().from(users).where(eq(users.id, demo.id));
    expect(row).toMatchObject({ username: "demo", passwordHash: null });
    expect(await validateSessionToken(session.token)).not.toBeNull();
  });

  it("lets an account keep a reserved username it already has, but nobody claim one", async () => {
    const demo = await makeSample("indexator");
    // Saving the profile with the unchanged (reserved) username works, also for sample accounts.
    const saved = await updateProfile(demo.id, {
      ...base,
      displayName: "Renamed",
      username: "indexator",
    });
    expect(saved.ok && saved.user.displayName).toBe("Renamed");
    expect(await checkUsernameAvailability("indexator", { exceptUserId: demo.id })).toMatchObject({
      available: true,
    });

    const user = await makeUser("climber@test.example", { username: "climber" });
    for (const reserved of ["admin", "support", "indexator"]) {
      expect(await updateProfile(user.id, { ...base, username: reserved })).toMatchObject({
        ok: false,
        field: "username",
      });
      expect(await checkUsernameAvailability(reserved, { exceptUserId: user.id })).toMatchObject({
        available: false,
      });
    }
    expect(toSessionUser(user).isSample).toBe(false);
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row.username).toBe("climber");
  });
});

describe("OAuth account linking", () => {
  const profile = (overrides: Partial<Parameters<typeof signInWithOAuthProfile>[0]> = {}) => ({
    provider: "github" as const,
    providerUserId: "gh-1",
    email: "octo@test.example",
    name: "Octo Cat",
    avatarUrl: null,
    ...overrides,
  });

  it("creates an account, then signs the same provider account in again", async () => {
    const first = await signInWithOAuthProfile(profile());
    expect(first).toMatchObject({ ok: true, isNewUser: true });
    const again = await signInWithOAuthProfile(profile({ email: "changed@test.example" }));
    expect(again.ok && again.user.id).toBe(first.ok && first.user.id);
    expect(again).toMatchObject({ isNewUser: false });
    expect(first.ok && first.user.passwordHash).toBeNull();
    expect(first.ok && first.user.emailVerifiedAt).not.toBeNull();
  });

  it("links to an existing account with the same verified e-mail", async () => {
    const user = await makeUser("linkme@test.example", { password: "link password 1" });
    await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, user.id));
    const result = await signInWithOAuthProfile(
      profile({ provider: "google", providerUserId: "g-1", email: "linkme@test.example" }),
    );
    expect(result).toMatchObject({ ok: true, isNewUser: false });
    expect(result.ok && result.user.id).toBe(user.id);
    expect(result.ok && result.user.passwordHash).not.toBeNull();
    expect(
      await db.select().from(oauthAccounts).where(eq(oauthAccounts.userId, user.id)),
    ).toHaveLength(1);
  });

  it("lists the providers linked to an account", async () => {
    const user = await makeUser("providers@test.example", { password: "provider password 1" });
    expect(await listLinkedOAuthProviders(user.id)).toEqual([]);
    await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, user.id));
    await signInWithOAuthProfile(
      profile({ provider: "github", providerUserId: "gh-9", email: "providers@test.example" }),
    );
    await signInWithOAuthProfile(
      profile({ provider: "google", providerUserId: "g-9", email: "providers@test.example" }),
    );
    expect(await listLinkedOAuthProviders(user.id)).toEqual([
      { id: "google", name: "Google" },
      { id: "github", name: "GitHub" },
    ]);
  });

  it("revokes the password of an unverified account it takes over", async () => {
    const squatter = await makeUser("victim@test.example", { password: "squatter password 1" });
    const session = await createSession(squatter.id);
    const result = await signInWithOAuthProfile(
      profile({ providerUserId: "gh-2", email: "victim@test.example" }),
    );
    expect(result.ok && result.user.id).toBe(squatter.id);
    expect(result.ok && result.user.passwordHash).toBeNull();
    expect(await validateSessionToken(session.token)).toBeNull();
  });

  it("refuses a provider account without a verified e-mail", async () => {
    expect(await signInWithOAuthProfile(profile({ providerUserId: "gh-3", email: null }))).toEqual({
      ok: false,
      reason: "email_unverified",
    });
  });
});
