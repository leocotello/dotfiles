import { describe, expect, it } from "vitest";

import { dailyContributions, topMovers } from "./contributions";

describe("dailyContributions", () => {
  it("adds up to the index's one-day move", () => {
    // Two companies, 50/50 at the open; A rises 10%, B falls 10%: the index is flat.
    const rows = [
      { id: "a", currentWeight: 0.55, change1d: 0.1 },
      { id: "b", currentWeight: 0.45, change1d: -0.1 },
    ];
    const result = dailyContributions(rows);
    expect(result.find((row) => row.id === "a")?.value).toBeCloseTo(0.05, 12);
    expect(result.find((row) => row.id === "b")?.value).toBeCloseTo(-0.05, 12);
    expect(result.reduce((sum, row) => sum + row.value, 0)).toBeCloseTo(0, 12);
  });

  it("keeps companies without a change in the opening weights but not in the result", () => {
    const rows = [
      { id: "a", currentWeight: 0.5, change1d: 0 },
      { id: "b", currentWeight: 0.5, change1d: null },
    ];
    expect(dailyContributions(rows)).toEqual([{ id: "a", value: 0 }]);
  });

  it("returns nothing before the composition took effect", () => {
    expect(dailyContributions([{ id: "a", currentWeight: null, change1d: 0.02 }])).toEqual([]);
    expect(dailyContributions([])).toEqual([]);
  });
});

describe("topMovers", () => {
  it("splits the largest gains and losses", () => {
    const { contributors, detractors } = topMovers(
      [
        { id: "a", value: 0.01 },
        { id: "b", value: -0.02 },
        { id: "c", value: 0.03 },
        { id: "d", value: -0.001 },
        { id: "e", value: 0 },
      ],
      1,
    );
    expect(contributors.map((row) => row.id)).toEqual(["c"]);
    expect(detractors.map((row) => row.id)).toEqual(["b"]);
  });
});
