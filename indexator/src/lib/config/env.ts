/**
 * Typed, validated access to environment variables. Server-only: secrets live here.
 *
 * Every variable has a safe default, so `npm run dev` works with no `.env` file at all (local
 * SQLite file, demo market data, e-mails written to the dev outbox). `.env.example` documents
 * each one. Invalid configuration fails fast at startup with a readable message.
 */

import "server-only";

import { z } from "zod";

const DATABASE_URL_PATTERN = /^(file:|libsql:|https?:|wss?:)|^:memory:$/;

const optionalString = z.string().trim().min(1).optional();

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),

    /** `file:` path for local SQLite, or a `libsql://` / `https://` URL for Turso / libSQL server. */
    DATABASE_URL: z
      .string()
      .trim()
      .regex(DATABASE_URL_PATTERN, "must start with file:, libsql:, https:, http:, wss: or ws:")
      .default("file:./.data/indexator.db"),
    /** Auth token for a remote libSQL / Turso database. Not used for `file:` URLs. */
    DATABASE_AUTH_TOKEN: optionalString,

    /** Public origin of the app, without a trailing slash. Used for share links, OG images, e-mails and OAuth callbacks. */
    APP_URL: z
      .url({ protocol: /^https?$/ })
      .default("http://localhost:3000")
      .transform((value) => value.replace(/\/+$/, "")),

    /** Id of the market-data provider. `demo` = deterministic synthetic prices, labelled as such everywhere. */
    MARKET_DATA_PROVIDER: z.string().trim().toLowerCase().min(1).default("demo"),
    /** API keys reserved for real provider adapters. None is registered yet, so they are unused. */
    TWELVE_DATA_API_KEY: optionalString,
    EODHD_API_KEY: optionalString,

    GOOGLE_CLIENT_ID: optionalString,
    GOOGLE_CLIENT_SECRET: optionalString,
    GITHUB_CLIENT_ID: optionalString,
    GITHUB_CLIENT_SECRET: optionalString,

    /** `dev` stores outgoing mail in the `outbox_emails` table; `resend` sends it for real. */
    EMAIL_TRANSPORT: z.enum(["dev", "resend"]).default("dev"),
    RESEND_API_KEY: optionalString,
    EMAIL_FROM: z.string().trim().min(1).default("Indexator <no-reply@indexator.example>"),

    /** Shared secret the scheduled refresh endpoint requires. Unset = the endpoint refuses every call. */
    CRON_SECRET: optionalString,

    /** One-click sign-in as the shared demo account. Defaults to on outside production. */
    ENABLE_DEMO_LOGIN: z.stringbool().optional(),

    /** Developer pages (the dev mailbox) in production builds. Always on outside production. */
    ENABLE_DEV_TOOLS: z.stringbool().default(false),

    /** Per-IP limits on sign-in, sign-up, demo sign-in and password reset. Only the e2e server turns them off. */
    AUTH_IP_RATE_LIMITS: z.stringbool().default(true),

    /**
     * How many reverse proxies in front of the app append to `X-Forwarded-For`. 0 = none: the
     * header is whatever the client sent and is ignored.
     */
    TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
  })
  .superRefine((value, ctx) => {
    const pairs = [
      ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
      ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"],
    ] as const;
    for (const [id, secret] of pairs) {
      if (Boolean(value[id]) !== Boolean(value[secret])) {
        ctx.addIssue({
          code: "custom",
          path: [value[id] ? secret : id],
          message: `${id} and ${secret} must be set together`,
        });
      }
    }
    if (value.EMAIL_TRANSPORT === "resend" && !value.RESEND_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["RESEND_API_KEY"],
        message: "is required when EMAIL_TRANSPORT=resend",
      });
    }
  })
  .transform((value) => ({
    ...value,
    ENABLE_DEMO_LOGIN: value.ENABLE_DEMO_LOGIN ?? value.NODE_ENV !== "production",
  }));

export type Env = z.infer<typeof envSchema>;

export type OAuthProvider = "google" | "github";

/**
 * Validates a set of environment variables. Empty strings count as "not set", so a copied
 * `.env.example` with blank values behaves like no file at all.
 *
 * @throws Error listing every invalid variable.
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const present = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value.trim() !== ""),
  );
  const result = envSchema.safeParse(present);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(env)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}

/** The validated environment of this process. */
export const env: Env = Object.freeze(parseEnv(process.env));

export const isProduction = env.NODE_ENV === "production";

/** Client id and secret of an OAuth provider, or `null` when that provider is not configured. */
export function oauthCredentials(
  provider: OAuthProvider,
  from: Env = env,
): { clientId: string; clientSecret: string } | null {
  const [clientId, clientSecret] =
    provider === "google"
      ? [from.GOOGLE_CLIENT_ID, from.GOOGLE_CLIENT_SECRET]
      : [from.GITHUB_CLIENT_ID, from.GITHUB_CLIENT_SECRET];
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** The OAuth providers that can be offered on the sign-in page, in display order. */
export function enabledOAuthProviders(from: Env = env): OAuthProvider[] {
  return (["google", "github"] as const).filter((provider) => oauthCredentials(provider, from));
}

/** API key for a real market-data provider id, or `undefined` when none is configured. */
export function marketDataApiKey(providerId: string, from: Env = env): string | undefined {
  switch (providerId) {
    case "twelvedata":
      return from.TWELVE_DATA_API_KEY;
    case "eodhd":
      return from.EODHD_API_KEY;
    default:
      return undefined;
  }
}

/** Absolute URL for a path of this app: `absoluteUrl("/i/ai-revolution")`. */
export function absoluteUrl(path: string = "/", from: Env = env): string {
  return `${from.APP_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
