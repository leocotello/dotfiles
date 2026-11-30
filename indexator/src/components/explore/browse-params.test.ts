import { describe, expect, it } from "vitest";

import { parseIndexListParams } from "@/lib/indices/schemas";

import {
  activeFilters,
  browseHref,
  clearFilters,
  constituentRangeOf,
  toSearchParams,
} from "./browse-params";

const parse = (search: string) =>
  parseIndexListParams(Object.fromEntries(new URLSearchParams(search)));

describe("browse params", () => {
  it("round-trips through the server parser", () => {
    const search =
      "category=energy,technology&country=BR&market=XNYS&sector=Energy&min=11&max=25&days=30&q=oil&picks=1&sort=performance&period=3M";
    const query = parse(search);
    expect(parse(toSearchParams(query).toString())).toEqual(query);
    expect(toSearchParams(query).get("category")).toBe("energy,technology");
  });

  it("drops the cursor and anything that is not a browse filter", () => {
    expect(browseHref({ cursor: "abc", scope: "visible", limit: 5, sort: "recent" })).toBe(
      "/explore/all?sort=recent",
    );
    expect(browseHref({}, "/explore/energy")).toBe("/explore/energy");
  });

  it("describes each filter as a removable chip", () => {
    const query = parse("category=energy,defense&country=BR&max=10&days=7&picks=1&sort=recent");
    const filters = activeFilters(query);
    expect(filters.map((filter) => filter.label)).toEqual([
      "Energy",
      "Defense",
      "Companies in Brazil",
      "Up to 10 companies",
      "Created in the last 7 days",
      "Editor's picks",
    ]);
    const withoutEnergy = filters[0].without;
    expect(withoutEnergy.category).toEqual(["defense"]);
    expect(withoutEnergy.sort).toBe("recent");
    expect(filters[3].without.maxConstituents).toBeUndefined();
    expect(browseHref(filters[1].without)).toContain("category=energy&");
  });

  it("clears filters but keeps the sort and period", () => {
    expect(clearFilters(parse("category=energy&min=2&sort=mostFollowed&period=1W"))).toEqual({
      sort: "mostFollowed",
      period: "1W",
    });
  });

  it("recognises the constituent buckets", () => {
    expect(constituentRangeOf(parse("max=10"))).toBe("small");
    expect(constituentRangeOf(parse("min=11&max=25"))).toBe("medium");
    expect(constituentRangeOf(parse("min=26"))).toBe("large");
    expect(constituentRangeOf(parse("min=3&max=3"))).toBeUndefined();
    expect(activeFilters(parse("min=3&max=3"))[0].label).toBe("3 companies");
  });
});
