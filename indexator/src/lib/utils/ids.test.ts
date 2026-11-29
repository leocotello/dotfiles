import { describe, expect, it } from "vitest";

import { ID_LENGTH, isId, newId, newToken } from "./ids";

describe("newId", () => {
  it("creates short alphanumeric ids", () => {
    const id = newId();
    expect(id).toHaveLength(ID_LENGTH);
    expect(id).toMatch(/^[0-9A-Za-z]+$/);
    expect(newId(20)).toHaveLength(20);
  });

  it("does not repeat", () => {
    const ids = new Set(Array.from({ length: 5000 }, () => newId()));
    expect(ids.size).toBe(5000);
  });
});

describe("newToken", () => {
  it("creates long URL-safe secrets", () => {
    const token = newToken();
    expect(token).toHaveLength(40);
    expect(token).toMatch(/^[0-9A-Za-z]+$/);
    expect(newToken()).not.toBe(token);
    expect(newToken(64)).toHaveLength(64);
  });
});

describe("isId", () => {
  it("accepts generated ids and readable seeded ids", () => {
    expect(isId(newId())).toBe(true);
    expect(isId("sp500")).toBe(true);
    expect(isId("sec_aapl-xnas")).toBe(true);
  });

  it("rejects anything that is not a plain id", () => {
    expect(isId("")).toBe(false);
    expect(isId("a b")).toBe(false);
    expect(isId("../etc/passwd")).toBe(false);
    expect(isId("x".repeat(65))).toBe(false);
    expect(isId("id'; drop table users;--")).toBe(false);
    expect(isId(42)).toBe(false);
    expect(isId(null)).toBe(false);
    expect(isId(undefined)).toBe(false);
  });
});
