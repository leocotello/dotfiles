import { describe, expect, it } from "vitest";

import { MarketDataError, isMarketDataError } from "./types";

describe("MarketDataError", () => {
  it("is an Error that carries a code and an optional cause", () => {
    const cause = new Error("socket hang up");
    const error = new MarketDataError("UNAVAILABLE", "Provider did not respond", { cause });
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(MarketDataError);
    expect(error.name).toBe("MarketDataError");
    expect(error.code).toBe("UNAVAILABLE");
    expect(error.message).toBe("Provider did not respond");
    expect(error.cause).toBe(cause);
    expect(error.stack).toContain("MarketDataError");
  });

  it("is recognised structurally, not only by instanceof", () => {
    expect(isMarketDataError(new MarketDataError("RATE_LIMITED", "Slow down"))).toBe(true);
    const lookalike = Object.assign(new Error("x"), { name: "MarketDataError", code: "NOT_FOUND" });
    expect(isMarketDataError(lookalike)).toBe(true);
    expect(isMarketDataError(new Error("plain"))).toBe(false);
    expect(isMarketDataError({ code: "NOT_FOUND" })).toBe(false);
    expect(isMarketDataError(null)).toBe(false);
  });
});
