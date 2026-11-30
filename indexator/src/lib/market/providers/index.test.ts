import { describe, expect, it } from "vitest";

import { parseEnv } from "@/lib/config/env";

import {
  createProvider,
  getProviderRegistration,
  PROVIDER_REGISTRY,
  type ProviderRegistry,
} from ".";
import { createDemoProvider, DEMO_PROVIDER_INFO } from "./demo";

const remoteInfo = { ...DEMO_PROVIDER_INFO, id: "twelvedata", name: "Fake remote", isDemo: false };

const registry: ProviderRegistry = {
  ...PROVIDER_REGISTRY,
  twelvedata: {
    info: remoteInfo,
    apiKeyEnvVar: "TWELVE_DATA_API_KEY",
    create: ({ apiKey }) => ({
      ...createDemoProvider(),
      info: { ...remoteInfo, description: `key:${apiKey}` },
    }),
  },
};

describe("provider registry", () => {
  it("creates the demo provider by default", () => {
    const provider = createProvider("demo", { env: parseEnv({}) });
    expect(provider.info.id).toBe("demo");
    expect(provider.info.isDemo).toBe(true);
    expect(getProviderRegistration("demo").info).toBe(DEMO_PROVIDER_INFO);
  });

  it("fails loudly for an unknown provider id", () => {
    expect(() => createProvider("bloomberg", { env: parseEnv({}) })).toThrow(
      /MARKET_DATA_PROVIDER="bloomberg".*registered: demo/,
    );
    expect(() => getProviderRegistration("toString")).toThrow(/not a registered/);
  });

  it("refuses a remote provider without its API key instead of falling back to demo", () => {
    expect(() => createProvider("twelvedata", { env: parseEnv({}), registry })).toThrow(
      /requires TWELVE_DATA_API_KEY.*refusing to fall back/,
    );
  });

  it("passes the API key to the remote factory", () => {
    const provider = createProvider("twelvedata", {
      env: parseEnv({ TWELVE_DATA_API_KEY: "secret" }),
      registry,
    });
    expect(provider.info.isDemo).toBe(false);
    expect(provider.info.description).toBe("key:secret");
  });
});
