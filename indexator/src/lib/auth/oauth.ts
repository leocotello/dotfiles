/**
 * Social sign-in with Google and GitHub (arctic 3). A provider is offered only when its client id
 * and secret are configured. The route handlers live in `src/app/api/auth/[provider]`.
 *
 * Account linking: a provider account is linked to an existing user with the same *verified*
 * e-mail address, or a new user is created. Unverified provider addresses are refused.
 */

import "server-only";

import { decodeIdToken, generateCodeVerifier, generateState, GitHub, Google } from "arctic";
import { and, eq } from "drizzle-orm";

import { absoluteUrl, oauthCredentials } from "@/lib/config/env";
import { db, oauthAccounts, sessions, users, type User } from "@/lib/db";
import { writeTransaction } from "@/lib/db/write-lock";
import { LIMITS } from "@/lib/domain/validators";

import type { OAuthProviderId, OAuthProviderInfo } from "./types";
import { createUser, findUserByEmail } from "./users";

export const OAUTH_PROVIDER_IDS = [
  "google",
  "github",
] as const satisfies readonly OAuthProviderId[];

const PROVIDER_NAMES: Record<OAuthProviderId, string> = { google: "Google", github: "GitHub" };

export function isOAuthProviderId(value: unknown): value is OAuthProviderId {
  return typeof value === "string" && (OAUTH_PROVIDER_IDS as readonly string[]).includes(value);
}

/** The callback URL to register with the provider. */
export function oauthCallbackUrl(provider: OAuthProviderId): string {
  return absoluteUrl(`/api/auth/${provider}/callback`);
}

/**
 * The social sign-in providers linked to a user, in display order (Settings → Security). Lists
 * linked accounts whether or not the provider is currently configured.
 */
export async function listLinkedOAuthProviders(
  userId: string,
): Promise<{ id: OAuthProviderId; name: string }[]> {
  const rows = await db
    .select({ provider: oauthAccounts.provider })
    .from(oauthAccounts)
    .where(eq(oauthAccounts.userId, userId));
  const linked = new Set<string>(rows.map((row) => row.provider));
  return OAUTH_PROVIDER_IDS.filter((id) => linked.has(id)).map((id) => ({
    id,
    name: PROVIDER_NAMES[id],
  }));
}

/** Providers with credentials configured, in display order, for the sign-in / sign-up pages. */
export function getEnabledOAuthProviders(): OAuthProviderInfo[] {
  return OAUTH_PROVIDER_IDS.filter((id) => oauthCredentials(id) !== null).map((id) => ({
    id,
    name: PROVIDER_NAMES[id],
    href: `/api/auth/${id}`,
  }));
}

export function isOAuthProviderEnabled(provider: string): provider is OAuthProviderId {
  return isOAuthProviderId(provider) && oauthCredentials(provider) !== null;
}

type ProviderClient = { kind: "google"; client: Google } | { kind: "github"; client: GitHub };

function providerClient(provider: OAuthProviderId): ProviderClient | null {
  const credentials = oauthCredentials(provider);
  if (!credentials) return null;
  const redirectUri = oauthCallbackUrl(provider);
  return provider === "google"
    ? {
        kind: "google",
        client: new Google(credentials.clientId, credentials.clientSecret, redirectUri),
      }
    : {
        kind: "github",
        client: new GitHub(credentials.clientId, credentials.clientSecret, redirectUri),
      };
}

export interface AuthorizationRequest {
  url: URL;
  state: string;
  /** PKCE verifier (Google). GitHub's arctic client does not use PKCE. */
  codeVerifier: string | null;
}

/** Builds the provider's authorization URL with a fresh state (and PKCE verifier). */
export function createAuthorizationRequest(provider: OAuthProviderId): AuthorizationRequest | null {
  const entry = providerClient(provider);
  if (!entry) return null;
  const state = generateState();
  if (entry.kind === "google") {
    const codeVerifier = generateCodeVerifier();
    const url = entry.client.createAuthorizationURL(state, codeVerifier, [
      "openid",
      "email",
      "profile",
    ]);
    url.searchParams.set("prompt", "select_account");
    return { url, state, codeVerifier };
  }
  const url = entry.client.createAuthorizationURL(state, ["read:user", "user:email"]);
  return { url, state, codeVerifier: null };
}

export interface OAuthProfile {
  provider: OAuthProviderId;
  providerUserId: string;
  /** Lower-cased; `null` when the provider has no verified address for the account. */
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
}

const USER_AGENT = "Indexator";

async function fetchJson<T>(url: string, accessToken: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`OAuth profile request failed (HTTP ${response.status}).`);
  return (await response.json()) as T;
}

interface GoogleIdTokenClaims {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

interface GitHubUser {
  id: number;
  login: string;
  name: string | null;
  avatar_url: string | null;
}

interface GitHubEmail {
  email: string;
  primary: boolean;
  verified: boolean;
}

/** Exchanges the authorization code and reads the account profile and verified e-mail. */
export async function fetchOAuthProfile(
  provider: OAuthProviderId,
  code: string,
  codeVerifier: string | null,
): Promise<OAuthProfile> {
  const entry = providerClient(provider);
  if (!entry) throw new Error(`OAuth provider ${provider} is not configured.`);

  if (entry.kind === "google") {
    if (!codeVerifier) throw new Error("Missing PKCE verifier.");
    const tokens = await entry.client.validateAuthorizationCode(code, codeVerifier);
    // The ID token comes straight from Google's token endpoint over TLS, so it can be decoded
    // without verifying its signature.
    const claims = decodeIdToken(tokens.idToken()) as GoogleIdTokenClaims;
    return {
      provider,
      providerUserId: claims.sub,
      email: claims.email && claims.email_verified === true ? claims.email.toLowerCase() : null,
      name: claims.name ?? null,
      avatarUrl: claims.picture ?? null,
    };
  }

  const tokens = await entry.client.validateAuthorizationCode(code);
  const accessToken = tokens.accessToken();
  const [profile, emails] = await Promise.all([
    fetchJson<GitHubUser>("https://api.github.com/user", accessToken),
    fetchJson<GitHubEmail[]>("https://api.github.com/user/emails", accessToken),
  ]);
  const verified = emails.filter((entry) => entry.verified);
  const email = (verified.find((entry) => entry.primary) ?? verified[0])?.email ?? null;
  return {
    provider,
    providerUserId: String(profile.id),
    email: email ? email.toLowerCase() : null,
    name: profile.name || profile.login,
    avatarUrl: profile.avatar_url,
  };
}

export type OAuthSignInResult =
  | { ok: true; user: User; isNewUser: boolean }
  | { ok: false; reason: "email_unverified" | "account_conflict" };

/**
 * Finds or creates the user behind a provider profile:
 * 1. an already linked provider account signs in its user;
 * 2. otherwise a user with the same verified e-mail is linked. If that account's own address was
 *    never verified, its password is removed and its sessions ended — whoever registered it
 *    without proving ownership of the address must not keep access (pre-hijacking defence);
 * 3. otherwise a new account is created (no password, e-mail verified).
 */
export async function signInWithOAuthProfile(profile: OAuthProfile): Promise<OAuthSignInResult> {
  const [existingLink] = await db
    .select({ user: users })
    .from(oauthAccounts)
    .innerJoin(users, eq(oauthAccounts.userId, users.id))
    .where(
      and(
        eq(oauthAccounts.provider, profile.provider),
        eq(oauthAccounts.providerUserId, profile.providerUserId),
      ),
    )
    .limit(1);
  if (existingLink) return { ok: true, user: existingLink.user, isNewUser: false };

  if (!profile.email) return { ok: false, reason: "email_unverified" };

  const existing = await findUserByEmail(profile.email);
  if (existing) {
    const now = new Date();
    const user = await writeTransaction(async (tx) => {
      await tx
        .insert(oauthAccounts)
        .values({
          provider: profile.provider,
          providerUserId: profile.providerUserId,
          userId: existing.id,
        })
        .onConflictDoNothing();
      if (existing.emailVerifiedAt) return existing;
      await tx.delete(sessions).where(eq(sessions.userId, existing.id));
      const [updated] = await tx
        .update(users)
        .set({ emailVerifiedAt: now, passwordHash: null })
        .where(eq(users.id, existing.id))
        .returning();
      return updated;
    });
    return { ok: true, user, isNewUser: false };
  }

  const email = profile.email;
  const displayName = (profile.name?.trim() || email.split("@")[0]).slice(0, LIMITS.displayNameMax);
  const created = await writeTransaction(async (tx) => {
    const result = await createUser(
      {
        email,
        displayName,
        emailVerified: true,
        avatarUrl: profile.avatarUrl,
      },
      tx,
    );
    if (!result.ok) return null;
    await tx.insert(oauthAccounts).values({
      provider: profile.provider,
      providerUserId: profile.providerUserId,
      userId: result.user.id,
    });
    return result.user;
  });
  if (!created) return { ok: false, reason: "account_conflict" };
  return { ok: true, user: created, isNewUser: true };
}
