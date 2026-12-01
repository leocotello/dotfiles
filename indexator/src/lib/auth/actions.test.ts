import { desc, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { db, outboxEmails, rateLimits, sessions, users } from "@/lib/db";
import { prepareDefaultTestDb } from "@/lib/db/testing";

import { hashedKey, rateLimit } from "./rate-limit";
import { sha256Hex } from "./tokens";
import { createUser } from "./users";

class Redirected extends Error {
  constructor(readonly path: string) {
    super(`redirect to ${path}`);
  }
}

const request = vi.hoisted(() => ({
  ip: "198.51.100.1",
  cookie: null as string | null,
  theme: null as string | null,
  resetToken: null as string | null,
  afterTasks: [] as (() => unknown)[],
}));

vi.mock("./cookies", () => ({
  getClientIp: async () => request.ip,
  getUserAgent: async () => "vitest",
  readSessionToken: async () => request.cookie,
  setSessionCookie: async (token: string) => {
    request.cookie = token;
  },
  deleteSessionCookie: async () => {
    request.cookie = null;
  },
  setThemeCookie: async (stored: { theme?: string } | null) => {
    request.theme = stored?.theme ?? "default";
  },
  readPasswordResetToken: async () => request.resetToken,
  deletePasswordResetCookie: async () => {
    request.resetToken = null;
  },
  tryCookieWrite: async (write: () => Promise<void>) => write(),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Redirected(path);
  },
}));
vi.mock("next/server", () => ({
  after: (task: () => unknown) => void request.afterTasks.push(task),
  connection: async () => {},
}));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  updateTag: vi.fn(),
}));

import * as actions from "./actions";

const PASSWORD = "correct horse 42";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

/** The path an action redirected to, or its result when it returned. */
async function outcome<T>(run: Promise<T>): Promise<T | { redirectedTo: string }> {
  try {
    return await run;
  } catch (error) {
    if (error instanceof Redirected) return { redirectedTo: error.path };
    throw error;
  }
}

async function flushAfter(): Promise<void> {
  for (const task of request.afterTasks.splice(0)) await task();
}

let userId: string;

beforeAll(async () => {
  await prepareDefaultTestDb();
  const created = await createUser({
    email: "member@test.example",
    displayName: "Member",
    password: PASSWORD,
  });
  if (!created.ok) throw new Error(created.error);
  userId = created.user.id;
});

beforeEach(async () => {
  request.ip = "198.51.100.1";
  request.cookie = null;
  request.theme = null;
  request.resetToken = null;
  request.afterTasks.length = 0;
  await db.delete(rateLimits);
  await db.delete(sessions);
});

describe("signInAction", () => {
  it("answers a wrong password and an unknown address in exactly the same way", async () => {
    const wrong = await actions.signInAction(
      null,
      form({ email: "member@test.example", password: "not the password" }),
    );
    const unknown = await actions.signInAction(
      null,
      form({ email: "nobody@test.example", password: "not the password" }),
    );
    expect(wrong).toEqual({ ok: false, error: "Incorrect email or password." });
    expect(unknown).toEqual(wrong);
    expect(request.cookie).toBeNull();
    expect(await db.select().from(sessions)).toEqual([]);
  });

  it("sets the theme cookie from the saved preference, so a new device shows it at once", async () => {
    await db
      .update(users)
      .set({ preferences: { theme: "dark" } })
      .where(eq(users.id, userId));
    try {
      await outcome(
        actions.signInAction(null, form({ email: "member@test.example", password: PASSWORD })),
      );
      expect(request.theme).toBe("dark");
    } finally {
      await db.update(users).set({ preferences: {} }).where(eq(users.id, userId));
    }
  });

  it("stores only the digest of the session token and never redirects off-site", async () => {
    for (const [next, expected] of [
      ["https://evil.example/phish", "/"],
      ["//evil.example", "/"],
      ["/\\evil.example", "/"],
      ["/library?tab=saved", "/library?tab=saved"],
    ]) {
      request.cookie = null;
      const result = await outcome(
        actions.signInAction(
          null,
          form({ email: "MEMBER@test.example", password: PASSWORD, next }),
        ),
      );
      expect(result, next).toEqual({ redirectedTo: expected });
      const token = request.cookie as string | null;
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const [row] = await db
        .select()
        .from(sessions)
        .where(eq(sessions.id, sha256Hex(token ?? "")));
      expect(row.userId).toBe(userId);
    }
    const stored = await db.select({ id: sessions.id }).from(sessions);
    expect(stored.some((row) => row.id === request.cookie)).toBe(false);
  });

  it("throttles guessing per address and network without locking the owner out", async () => {
    const attempt = (password: string, email = "member@test.example") =>
      outcome(actions.signInAction(null, form({ email, password })));
    for (let n = 0; n < 8; n += 1) {
      expect(await attempt("guess number one")).toMatchObject({
        error: "Incorrect email or password.",
      });
    }
    // The guessing network is stopped for this address, even with the right password…
    const locked = await attempt(PASSWORD);
    expect(locked).toMatchObject({ ok: false });
    expect((locked as { error: string }).error).toMatch(/Too many attempts/);
    expect(request.cookie).toBeNull();

    // …but other accounts still work from it…
    const other = await createUser({
      email: "other@test.example",
      displayName: "Other",
      password: PASSWORD,
    });
    expect(other.ok).toBe(true);
    expect(await attempt(PASSWORD, "other@test.example")).toEqual({ redirectedTo: "/" });

    // …and the owner, on their own connection, still gets in.
    request.cookie = null;
    request.ip = "203.0.113.50";
    expect(await attempt(PASSWORD)).toEqual({ redirectedTo: "/" });

    // A network that keeps guessing across addresses is stopped as a whole (30 per 15 min).
    request.ip = "198.51.100.77";
    for (let n = 0; n < 30; n += 1) {
      await rateLimit("sign-in:ip:198.51.100.77", { limit: 30, windowSeconds: 15 * 60 });
    }
    expect(((await attempt(PASSWORD, "other@test.example")) as { error: string }).error).toMatch(
      /Too many attempts/,
    );
  }, 30_000);

  it("caps attempts per account across networks, far above a handful of wrong passwords", async () => {
    const attempt = (password: string) =>
      outcome(actions.signInAction(null, form({ email: "member@test.example", password })));
    // Guesses spread over many networks: none of them reaches its own limit.
    const emailKey = hashedKey("sign-in:email", "member@test.example");
    for (let n = 0; n < 99; n += 1) {
      await rateLimit(emailKey, { limit: 100, windowSeconds: 15 * 60 });
    }
    request.ip = "203.0.113.60";
    expect(await attempt(PASSWORD)).toEqual({ redirectedTo: "/" });
    request.cookie = null;
    expect(((await attempt(PASSWORD)) as { error: string }).error).toMatch(/Too many attempts/);
  });

  it("without a known network address, eight wrong passwords lock nobody out", async () => {
    request.ip = "unknown";
    const attempt = (password: string) =>
      outcome(actions.signInAction(null, form({ email: "member@test.example", password })));
    for (let n = 0; n < 9; n += 1) {
      expect(await attempt("guess number one")).toMatchObject({
        error: "Incorrect email or password.",
      });
    }
    expect(await attempt(PASSWORD)).toEqual({ redirectedTo: "/" });
  }, 30_000);
});

describe("signUpAction", () => {
  it("refuses a taken username the same way whether or not the e-mail is registered", async () => {
    const taken = await createUser({
      email: "taken-name@test.example",
      displayName: "Taken",
      username: "taken_name",
      password: PASSWORD,
    });
    expect(taken.ok).toBe(true);
    const signUp = (email: string) =>
      outcome(
        actions.signUpAction(
          null,
          form({ email, password: PASSWORD, displayName: "Probe", username: "taken_name" }),
        ),
      );
    const registered = await signUp("member@test.example");
    const unregistered = await signUp("nobody-here@test.example");
    expect(registered).toEqual(unregistered);
    expect(registered).toMatchObject({
      ok: false,
      fieldErrors: { username: ["This username is already taken."] },
    });
    expect(request.cookie).toBeNull();
  });
});

describe("password recovery", () => {
  it("gives the same answer for known and unknown addresses and a link that works once", async () => {
    const known = await actions.requestPasswordResetAction(
      null,
      form({ email: "member@test.example" }),
    );
    const unknown = await actions.requestPasswordResetAction(
      null,
      form({ email: "nobody@test.example" }),
    );
    expect(known.ok).toBe(true);
    expect(unknown).toEqual(known);
    await flushAfter();

    const mails = await db.select().from(outboxEmails).orderBy(desc(outboxEmails.createdAt));
    expect(mails.map((mail) => mail.toEmail)).toEqual(["member@test.example"]);
    const token = mails[0].bodyText.match(/\/reset-password\/([A-Za-z0-9_-]+)/)?.[1] ?? "";

    // A session that exists before the reset must not survive it.
    await outcome(
      actions.signInAction(null, form({ email: "member@test.example", password: PASSWORD })),
    );
    const before = request.cookie;
    const fields = { password: "brand new secret 7", confirmPassword: "brand new secret 7" };
    // Without the cookie the mailed link sets, nothing can be reset: a token in the form is ignored.
    expect(
      await outcome(actions.resetPasswordAction(null, form({ ...fields, token }))),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/invalid or has expired/) });
    request.resetToken = token;
    expect(await outcome(actions.resetPasswordAction(null, form(fields)))).toEqual({
      redirectedTo: "/",
    });
    expect(request.resetToken).toBeNull();
    expect(request.cookie).not.toBe(before);
    const live = await db.select({ id: sessions.id }).from(sessions);
    expect(live.map((row) => row.id)).toEqual([sha256Hex(request.cookie ?? "")]);

    request.resetToken = token;
    const again = await outcome(actions.resetPasswordAction(null, form(fields)));
    expect(again).toMatchObject({ ok: false });
    expect(request.resetToken).toBeNull();
    expect((again as { error: string }).error).toMatch(/invalid or has expired/);

    const [row] = await db.select().from(users).where(eq(users.id, userId));
    expect(row.emailVerifiedAt).not.toBeNull();
    // Restore the password the other tests use.
    request.cookie = null;
    await db.delete(rateLimits);
    await db.delete(outboxEmails);
    await actions.requestPasswordResetAction(null, form({ email: "member@test.example" }));
    await flushAfter();
    const [mail] = await db.select().from(outboxEmails);
    const fresh = mail.bodyText.match(/\/reset-password\/([A-Za-z0-9_-]+)/)?.[1] ?? "";
    request.resetToken = fresh;
    await outcome(
      actions.resetPasswordAction(null, form({ password: PASSWORD, confirmPassword: PASSWORD })),
    );
  });

  it("sends at most 3 links an hour to one address without changing its answer", async () => {
    await db.delete(outboxEmails);
    const answers = [];
    for (let n = 0; n < 5; n += 1) {
      answers.push(
        await actions.requestPasswordResetAction(null, form({ email: "member@test.example" })),
      );
    }
    await flushAfter();
    expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(1);
    expect(await db.select().from(outboxEmails)).toHaveLength(3);
  });
});

describe("account actions", () => {
  it("need a session and act on the session's user only", async () => {
    const signedOut = { ok: false, error: "Please sign in to continue." };
    expect(await actions.updatePreferencesAction({ theme: "dark" })).toEqual(signedOut);
    expect(
      await actions.changePasswordAction(
        null,
        form({ newPassword: "another secret 9", confirmPassword: "another secret 9" }),
      ),
    ).toEqual(signedOut);
    expect(await actions.deleteAccountAction(null, form({ password: PASSWORD }))).toEqual(
      signedOut,
    );
    expect(
      await actions.updateProfileAction(
        null,
        form({ displayName: "X", username: "member_x", avatarColor: "sand" }),
      ),
    ).toEqual(signedOut);
    expect(await actions.completeOnboardingAction({ interests: [] })).toEqual(signedOut);

    await outcome(
      actions.signInAction(null, form({ email: "member@test.example", password: PASSWORD })),
    );
    expect(
      await actions.updatePreferencesAction({ theme: "dark", userId: "someone-else" }),
    ).toMatchObject({ ok: false });
    const saved = await actions.updatePreferencesAction({ theme: "dark" });
    expect(saved.ok).toBe(true);
    const [row] = await db.select().from(users).where(eq(users.id, userId));
    expect(row.preferences?.theme).toBe("dark");
    expect(
      await outcome(actions.completeOnboardingAction({ interests: [], next: "//evil.example" })),
    ).toEqual({
      redirectedTo: "/",
    });
  });

  it("saves interests from settings without redirecting", async () => {
    expect(await actions.updateInterestsAction({ interests: ["energy"] })).toEqual({
      ok: false,
      error: "Please sign in to continue.",
    });
    await outcome(
      actions.signInAction(null, form({ email: "member@test.example", password: PASSWORD })),
    );
    expect(await actions.updateInterestsAction({ interests: ["not-a-category"] })).toMatchObject({
      ok: false,
    });
    expect(
      await actions.updateInterestsAction({ interests: ["energy"], userId: "someone-else" }),
    ).toMatchObject({ ok: false });
    expect(
      await actions.updateInterestsAction({ interests: ["energy", "technology", "energy"] }),
    ).toEqual({ ok: true, interests: ["energy", "technology"] });
    const [row] = await db.select().from(users).where(eq(users.id, userId));
    expect(row.interests).toEqual(["energy", "technology"]);
  });

  it("sign-out ends the session in the database, not only the cookie", async () => {
    await outcome(
      actions.signInAction(null, form({ email: "member@test.example", password: PASSWORD })),
    );
    expect(await db.select().from(sessions)).toHaveLength(1);
    expect(await outcome(actions.signOutAction())).toEqual({ redirectedTo: "/" });
    expect(request.cookie).toBeNull();
    expect(await db.select().from(sessions)).toEqual([]);
  });
});
