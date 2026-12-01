import { describe, expect, it } from "vitest";

import { dominantTimeZone } from "./session-zone";

describe("dominantTimeZone", () => {
  it("picks the zone with the most weight, not the zone of the largest holding", () => {
    expect(
      dominantTimeZone([
        { weight: 0.12, timeZone: "Asia/Taipei" },
        { weight: 0.08, timeZone: "America/New_York" },
        { weight: 0.07, timeZone: "America/New_York" },
        { weight: 0.05, timeZone: "Asia/Seoul" },
      ]),
    ).toBe("America/New_York");
  });

  it("breaks a tie by name and ignores holdings without a known zone", () => {
    expect(
      dominantTimeZone([
        { weight: 0.5, timeZone: "Europe/Paris" },
        { weight: 0.5, timeZone: "America/Sao_Paulo" },
        { weight: 0.9, timeZone: null },
      ]),
    ).toBe("America/Sao_Paulo");
  });

  it("falls back to UTC without any zone", () => {
    expect(dominantTimeZone([])).toBe("UTC");
    expect(dominantTimeZone([{ weight: 1, timeZone: null }])).toBe("UTC");
  });
});
