import { describe, expect, it } from "vitest";

import { CURRENT_SCRYPT_PARAMS, hashPassword, needsRehash, verifyPassword } from "./password";

const FAST = { N: 2 ** 10, r: 8, p: 1 };

describe("password hashing", () => {
  it("round-trips with the current parameters and stores them in the hash", async () => {
    const hash = await hashPassword("correct horse 42");
    expect(hash).toMatch(/^scrypt\$32768\$8\$3\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(await verifyPassword("correct horse 42", hash)).toBe(true);
    expect(needsRehash(hash)).toBe(false);
  });

  it("rejects a wrong password", async () => {
    const hash = await hashPassword("correct horse 42", FAST);
    expect(await verifyPassword("correct horse 43", hash)).toBe(false);
    expect(await verifyPassword("", hash)).toBe(false);
  });

  it("uses a fresh salt per hash", async () => {
    const [a, b] = await Promise.all([
      hashPassword("same pw 1", FAST),
      hashPassword("same pw 1", FAST),
    ]);
    expect(a).not.toBe(b);
  });

  it("never matches a tampered or malformed hash", async () => {
    const hash = await hashPassword("tamper me 1", FAST);
    const parts = hash.split("$");
    const digest = Buffer.from(parts[5], "base64");
    digest[0] ^= 0xff;
    const flipped = [...parts.slice(0, 5), digest.toString("base64")].join("$");
    expect(await verifyPassword("tamper me 1", flipped)).toBe(false);
    const otherSalt = [...parts.slice(0, 4), Buffer.alloc(16, 1).toString("base64"), parts[5]].join(
      "$",
    );
    expect(await verifyPassword("tamper me 1", otherSalt)).toBe(false);
    expect(await verifyPassword("tamper me 1", "")).toBe(false);
    expect(await verifyPassword("tamper me 1", "bcrypt$foo")).toBe(false);
    // Absurd cost parameters are refused instead of exhausting memory.
    expect(
      await verifyPassword("tamper me 1", ["scrypt", 2 ** 30, ...parts.slice(2)].join("$")),
    ).toBe(false);
    expect(await verifyPassword("tamper me 1", ["scrypt", 1000, ...parts.slice(2)].join("$"))).toBe(
      false,
    );
  });

  it("flags weaker parameters for rehashing", async () => {
    const weak = await hashPassword("old password 1", FAST);
    expect(needsRehash(weak)).toBe(true);
    expect(needsRehash(weak, FAST)).toBe(false);
    expect(needsRehash("garbage")).toBe(true);
    expect(CURRENT_SCRYPT_PARAMS.N).toBeGreaterThanOrEqual(2 ** 15);
  });

  it("uses at least the work OWASP lists as the minimum for scrypt and upgrades older hashes", async () => {
    // N=2^17 r=8 p=1, N=2^16 r=8 p=2 and N=2^15 r=8 p=3 are the listed equivalents.
    const { N, r, p } = CURRENT_SCRYPT_PARAMS;
    expect(r).toBeGreaterThanOrEqual(8);
    expect(N * p).toBeGreaterThanOrEqual(2 ** 15 * 3);
    const previous = await hashPassword("older password 1", { N: 2 ** 15, r: 8, p: 1 });
    expect(await verifyPassword("older password 1", previous)).toBe(true);
    expect(needsRehash(previous)).toBe(true);
    expect(needsRehash(await hashPassword("older password 1"))).toBe(false);
  });
});
