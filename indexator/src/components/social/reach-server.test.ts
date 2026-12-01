import { describe, expect, it } from "vitest";

import { reachServer, UNREACHABLE_MESSAGE } from "./reach-server";

describe("reachServer", () => {
  it("passes the action's own result through, failures included", async () => {
    await expect(reachServer(async () => ({ ok: true as const, count: 3 }))).resolves.toEqual({
      ok: true,
      count: 3,
    });
    const failure = { ok: false as const, code: "invalid" as const, error: "Nope" };
    await expect(reachServer(async () => failure)).resolves.toBe(failure);
  });

  it("turns a rejected call (offline, server down) into an unreachable failure", async () => {
    await expect(
      reachServer(() => Promise.reject(new TypeError("Failed to fetch"))),
    ).resolves.toEqual({ ok: false, code: "unreachable", error: UNREACHABLE_MESSAGE });
  });
});
