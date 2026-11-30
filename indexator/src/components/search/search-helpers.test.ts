import { describe, expect, it } from "vitest";

import { highlightParts } from "./highlight";
import { addRecentSearch, MAX_RECENT_SEARCHES, parseRecentSearches } from "./recent-searches";

describe("highlightParts", () => {
  it("marks every occurrence, ignoring case", () => {
    expect(highlightParts("Global Energy Index", "energy")).toEqual([
      { text: "Global ", match: false },
      { text: "Energy", match: true },
      { text: " Index", match: false },
    ]);
    expect(highlightParts("nana", "na")).toEqual([
      { text: "na", match: true },
      { text: "na", match: true },
    ]);
  });

  it("matches across accents and keeps the original spelling", () => {
    expect(highlightParts("Banco do Brasil São Paulo", "sao")).toEqual([
      { text: "Banco do Brasil ", match: false },
      { text: "São", match: true },
      { text: " Paulo", match: false },
    ]);
    expect(highlightParts("Nestle", "Nestlé")).toEqual([{ text: "Nestle", match: true }]);
  });

  it("returns the text unmarked for an empty or missing query", () => {
    expect(highlightParts("NVIDIA", "  ")).toEqual([{ text: "NVIDIA", match: false }]);
    expect(highlightParts("NVIDIA", "tesla")).toEqual([{ text: "NVIDIA", match: false }]);
    expect(highlightParts("", "x")).toEqual([]);
  });
});

describe("recent searches", () => {
  it("puts the newest first without duplicates and keeps a few", () => {
    let list: string[] = [];
    for (const query of ["space", "nvidia", "Space ", "  "]) list = addRecentSearch(list, query);
    expect(list).toEqual(["Space", "nvidia"]);
    for (let i = 0; i < 10; i += 1) list = addRecentSearch(list, `q${i}`);
    expect(list).toHaveLength(MAX_RECENT_SEARCHES);
    expect(list[0]).toBe("q9");
  });

  it("parses stored data defensively", () => {
    expect(parseRecentSearches(null)).toEqual([]);
    expect(parseRecentSearches("not json")).toEqual([]);
    expect(parseRecentSearches('{"a":1}')).toEqual([]);
    expect(parseRecentSearches('["energy", 4, "", "Energy", "ai"]')).toEqual(["energy", "ai"]);
  });
});
