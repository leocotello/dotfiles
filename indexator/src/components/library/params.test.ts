import { describe, expect, it } from "vitest";

import type { IndexCardData } from "@/lib/indices/types";

import { libraryHref, moveItem, parseLibraryParams, sortCards } from "./params";

function card(name: string, ret1y: number | null, followersCount = 0): IndexCardData {
  return {
    id: name,
    name,
    followersCount,
    stats: ret1y === null ? null : { ret1y },
  } as unknown as IndexCardData;
}

describe("parseLibraryParams", () => {
  it("defaults to the created tab, recent sort, no cursor", () => {
    expect(parseLibraryParams({})).toEqual({ tab: "created", sort: "recent", cursor: null });
  });

  it("accepts known tabs and sorts, and ignores sorts a tab does not offer", () => {
    expect(parseLibraryParams({ tab: "saved", sort: "performance" })).toMatchObject({
      tab: "saved",
      sort: "performance",
    });
    expect(parseLibraryParams({ tab: "drafts", sort: "performance" }).sort).toBe("recent");
    expect(parseLibraryParams({ tab: "nope" }).tab).toBe("created");
    expect(parseLibraryParams({ tab: ["following", "saved"], cursor: " 24 " })).toMatchObject({
      tab: "following",
      cursor: "24",
    });
  });
});

describe("libraryHref", () => {
  it("leaves defaults out", () => {
    expect(libraryHref("created")).toBe("/library");
    expect(libraryHref("drafts", { sort: "recent" })).toBe("/library?tab=drafts");
    expect(libraryHref("saved", { sort: "name", cursor: "60" })).toBe(
      "/library?tab=saved&sort=name&cursor=60",
    );
  });
});

describe("sortCards", () => {
  const items = [card("beta", 0.1, 3), card("Alpha", null, 9), card("gamma", 0.4, 1)];

  it("keeps the server order for recent", () => {
    expect(sortCards(items, "recent").map((item) => item.name)).toEqual(["beta", "Alpha", "gamma"]);
  });

  it("sorts by name, followers and 1-year return with missing figures last", () => {
    expect(sortCards(items, "name").map((item) => item.name)).toEqual(["Alpha", "beta", "gamma"]);
    expect(sortCards(items, "followers").map((item) => item.name)).toEqual([
      "Alpha",
      "beta",
      "gamma",
    ]);
    expect(sortCards(items, "performance").map((item) => item.name)).toEqual([
      "gamma",
      "beta",
      "Alpha",
    ]);
  });
});

describe("moveItem", () => {
  it("swaps with the neighbour and ignores moves past either end", () => {
    expect(moveItem(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    expect(moveItem(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });
});
