import { describe, expect, it } from "vitest";

import {
  addEntry,
  describeTotal,
  distributeRemainder,
  equalBps,
  formatBps,
  isComplete,
  parsePercentInput,
  removeEntry,
  resetToEqual,
  setWeight,
  toggleLock,
  totalBps,
  type WeightEntry,
} from "./weights";

const entries = (...bps: number[]): WeightEntry[] =>
  bps.map((value, index) => ({ id: `s${index}`, bps: value, locked: false }));

describe("equalBps", () => {
  it("splits 100% exactly with the largest remainder", () => {
    expect(equalBps(3)).toEqual([3334, 3333, 3333]);
    expect(totalBps(equalBps(7).map((bps) => ({ bps })))).toBe(10_000);
    expect(equalBps(0)).toEqual([]);
  });
});

describe("setWeight and locks", () => {
  it("changes only the named company and clamps to 0–100%", () => {
    const next = setWeight(entries(5000, 5000), "s0", 12_000);
    expect(next.map((entry) => entry.bps)).toEqual([10_000, 5000]);
    expect(setWeight(entries(5000, 5000), "s1", -3)[1].bps).toBe(0);
  });

  it("leaves a locked weight alone", () => {
    const locked = toggleLock(entries(5000, 5000), "s0");
    expect(setWeight(locked, "s0", 100)[0].bps).toBe(5000);
  });
});

describe("distributeRemainder", () => {
  it("spreads what is missing over the unlocked companies", () => {
    const start = toggleLock(entries(4000, 1000, 1000), "s0");
    const next = distributeRemainder(start);
    expect(next.map((entry) => entry.bps)).toEqual([4000, 3000, 3000]);
    expect(isComplete(next)).toBe(true);
  });

  it("takes an excess from the unlocked companies without going below zero", () => {
    const next = distributeRemainder(entries(9000, 1000, 500));
    expect(totalBps(next)).toBe(10_000);
    expect(next.every((entry) => entry.bps >= 0)).toBe(true);
  });

  it("does nothing when every company is locked", () => {
    const locked = toggleLock(toggleLock(entries(3000, 3000), "s0"), "s1");
    expect(distributeRemainder(locked).map((entry) => entry.bps)).toEqual([3000, 3000]);
  });
});

describe("adding and removing", () => {
  it("keeps a complete set complete when a company is added", () => {
    const next = addEntry(entries(5000, 5000), { id: "new" });
    expect(totalBps(next)).toBe(10_000);
    expect(next[2]).toMatchObject({ id: "new", locked: false });
    expect(next[2].bps).toBeGreaterThan(3000);
  });

  it("hands a removed weight to the others in proportion", () => {
    const next = removeEntry(entries(5000, 3000, 2000), "s0");
    expect(next.map((entry) => entry.bps)).toEqual([6000, 4000]);
  });

  it("resets to equal and releases every lock", () => {
    const next = resetToEqual(toggleLock(entries(9000, 1000, 0), "s0"));
    expect(next.map((entry) => entry.bps)).toEqual([3334, 3333, 3333]);
    expect(next.some((entry) => entry.locked)).toBe(false);
  });
});

describe("display and input", () => {
  it("describes the running total", () => {
    expect(describeTotal(entries(5000, 5000)).status).toBe("complete");
    expect(describeTotal(entries(5000, 4000))).toMatchObject({
      status: "under",
      remainder: 1000,
      message: "10.00% left to allocate.",
    });
    expect(describeTotal(entries(6000, 5000)).message).toBe("10.00% over 100%.");
  });

  it("formats basis points and reads typed percentages", () => {
    expect(formatBps(3334)).toBe("33.34");
    expect(parsePercentInput("12.5")).toBe(1250);
    expect(parsePercentInput("12,34 %")).toBe(1234);
    expect(parsePercentInput("150")).toBe(10_000);
    expect(parsePercentInput("abc")).toBeNull();
    expect(parsePercentInput("")).toBeNull();
  });
});
