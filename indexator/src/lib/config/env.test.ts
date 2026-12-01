import { describe, expect, it } from "vitest";

import {
  absoluteUrl,
  enabledOAuthProviders,
  env,
  marketDataApiKey,
  oauthCredentials,
  parseEnv,
} from "./env";

describe("parseEnv", () => {
  it("works with nothing set", () => {
    expect(parseEnv({})).toEqual({
      NODE_ENV: "development",
      DATABASE_URL: "file:./.data/indexator.db",
      APP_URL: "http://localhost:3000",
      MARKET_DATA_PROVIDER: "demo",
      EMAIL_TRANSPORT: "dev",
      EMAIL_FROM: "Indexator <no-reply@indexator.example>",
      ENABLE_DEMO_LOGIN: true,
      ENABLE_DEV_TOOLS: false,
      AUTH_IP_RATE_LIMITS: true,
      TRUSTED_PROXY_HOPS: 0,
    });
  });

  it("treats blank values as not set", () => {
    const parsed = parseEnv({
      DATABASE_URL: "",
      APP_URL: "   ",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      ENABLE_DEMO_LOGIN: "",
      CRON_SECRET: " ",
    });
    expect(parsed.DATABASE_URL).toBe("file:./.data/indexator.db");
    expect(parsed.APP_URL).toBe("http://localhost:3000");
    expect(parsed.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(parsed.CRON_SECRET).toBeUndefined();
    expect(parsed.ENABLE_DEMO_LOGIN).toBe(true);
  });

  it("enables the demo login by default outside production only", () => {
    expect(parseEnv({ NODE_ENV: "development" }).ENABLE_DEMO_LOGIN).toBe(true);
    expect(parseEnv({ NODE_ENV: "test" }).ENABLE_DEMO_LOGIN).toBe(true);
    expect(parseEnv({ NODE_ENV: "production" }).ENABLE_DEMO_LOGIN).toBe(false);
    expect(parseEnv({ NODE_ENV: "production", ENABLE_DEMO_LOGIN: "true" }).ENABLE_DEMO_LOGIN).toBe(
      true,
    );
    expect(
      parseEnv({ NODE_ENV: "development", ENABLE_DEMO_LOGIN: "false" }).ENABLE_DEMO_LOGIN,
    ).toBe(false);
    expect(parseEnv({ ENABLE_DEMO_LOGIN: "1" }).ENABLE_DEMO_LOGIN).toBe(true);
    expect(parseEnv({ ENABLE_DEMO_LOGIN: "0" }).ENABLE_DEMO_LOGIN).toBe(false);
    expect(() => parseEnv({ ENABLE_DEMO_LOGIN: "maybe" })).toThrow(/ENABLE_DEMO_LOGIN/);
  });

  it("accepts local and remote database URLs", () => {
    for (const url of [
      "file:./.data/e2e.db",
      "file:/var/lib/indexator/app.db",
      "libsql://indexator-acme.turso.io",
      "https://db.example.com",
      ":memory:",
    ]) {
      expect(parseEnv({ DATABASE_URL: url }).DATABASE_URL, url).toBe(url);
    }
    expect(() => parseEnv({ DATABASE_URL: "postgres://localhost/app" })).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ DATABASE_URL: "./app.db" })).toThrow(/DATABASE_URL/);
  });

  it("normalises the app URL and rejects non-http origins", () => {
    expect(parseEnv({ APP_URL: "https://indexator.app/" }).APP_URL).toBe("https://indexator.app");
    expect(parseEnv({ APP_URL: "http://localhost:3100" }).APP_URL).toBe("http://localhost:3100");
    expect(() => parseEnv({ APP_URL: "indexator.app" })).toThrow(/APP_URL/);
    expect(() => parseEnv({ APP_URL: "ftp://indexator.app" })).toThrow(/APP_URL/);
  });

  it("lower-cases the provider id", () => {
    expect(parseEnv({ MARKET_DATA_PROVIDER: " TwelveData " }).MARKET_DATA_PROVIDER).toBe(
      "twelvedata",
    );
  });

  it("requires OAuth credentials in pairs", () => {
    expect(() => parseEnv({ GOOGLE_CLIENT_ID: "id" })).toThrow(
      /GOOGLE_CLIENT_SECRET: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together/,
    );
    expect(() => parseEnv({ GITHUB_CLIENT_SECRET: "secret" })).toThrow(/GITHUB_CLIENT_ID/);
    expect(parseEnv({ GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "secret" })).toMatchObject({
      GITHUB_CLIENT_ID: "id",
      GITHUB_CLIENT_SECRET: "secret",
    });
  });

  it("requires a Resend key for the resend transport", () => {
    expect(() => parseEnv({ EMAIL_TRANSPORT: "resend" })).toThrow(
      /RESEND_API_KEY: is required when EMAIL_TRANSPORT=resend/,
    );
    expect(parseEnv({ EMAIL_TRANSPORT: "resend", RESEND_API_KEY: "re_123" }).EMAIL_TRANSPORT).toBe(
      "resend",
    );
    expect(() => parseEnv({ EMAIL_TRANSPORT: "smtp" })).toThrow(/EMAIL_TRANSPORT/);
  });

  it("reports every problem at once", () => {
    let message = "";
    try {
      parseEnv({ APP_URL: "nope", EMAIL_TRANSPORT: "smtp", NODE_ENV: "staging" });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("Invalid environment configuration");
    expect(message).toContain("APP_URL");
    expect(message).toContain("EMAIL_TRANSPORT");
    expect(message).toContain("NODE_ENV");
  });

  it("ignores unrelated variables", () => {
    const parsed = parseEnv({ PATH: "/usr/bin", HOME: "/root", SOME_OTHER_SECRET: "x" });
    expect(parsed).not.toHaveProperty("PATH");
    expect(parsed).not.toHaveProperty("SOME_OTHER_SECRET");
  });
});

describe("helpers", () => {
  const configured = parseEnv({
    APP_URL: "https://indexator.app",
    GOOGLE_CLIENT_ID: "g-id",
    GOOGLE_CLIENT_SECRET: "g-secret",
    TWELVE_DATA_API_KEY: "td-key",
  });

  it("exposes OAuth credentials only for configured providers", () => {
    expect(oauthCredentials("google", configured)).toEqual({
      clientId: "g-id",
      clientSecret: "g-secret",
    });
    expect(oauthCredentials("github", configured)).toBeNull();
    expect(enabledOAuthProviders(configured)).toEqual(["google"]);
    expect(enabledOAuthProviders(parseEnv({}))).toEqual([]);
  });

  it("finds the API key of the selected provider", () => {
    expect(marketDataApiKey("twelvedata", configured)).toBe("td-key");
    expect(marketDataApiKey("eodhd", configured)).toBeUndefined();
    expect(marketDataApiKey("demo", configured)).toBeUndefined();
  });

  it("builds absolute URLs", () => {
    expect(absoluteUrl("/i/ai-revolution", configured)).toBe(
      "https://indexator.app/i/ai-revolution",
    );
    expect(absoluteUrl("u/demo", configured)).toBe("https://indexator.app/u/demo");
    expect(absoluteUrl(undefined, configured)).toBe("https://indexator.app/");
  });
});

describe("env (this process)", () => {
  it("is parsed, frozen and points tests at a throwaway database", () => {
    expect(env.NODE_ENV).toBe("test");
    expect(Object.isFrozen(env)).toBe(true);
    expect(env.DATABASE_URL).toMatch(/^file:.*indexator-vitest-.*test\.db$/);
    expect(env.DATABASE_URL).not.toContain(".data/indexator.db");
  });
});
