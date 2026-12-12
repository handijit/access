import { describe, expect, test } from "vitest";

import { createSecretHasher, DEFAULT_HASH_COST } from "../../lib/node";

describe("the secret hasher", () => {
  test("should hash with scrypt, a new salt each time, NFC first", () => {
    const hasher = createSecretHasher({
      cost: 1024,
      blockSize: 8,
      parallelization: 1,
    });
    const first = hasher.hash("şifre-123");
    expect(first).toMatch(
      /^scrypt\$1024\$8\$1\$[A-Za-z0-9+/]+=*\$[A-Za-z0-9+/]+=*$/
    );
    expect(hasher.hash("şifre-123")).not.toBe(first);
    expect(hasher.verify("şifre-123", first)).toBe(true);
    // "ş" written as s + combining cedilla is the same password.
    expect(hasher.verify("şifre-123", first)).toBe(true);
    expect(hasher.verify("sifre-123", first)).toBe(false);
    expect(hasher.verify(5 as unknown as string, first)).toBe(false);
    expect(hasher.needsRehash(first)).toBe(false);
    expect(() => hasher.hash(3 as unknown as string)).toThrow(TypeError);
  });

  test("should use the OWASP cost by default and rehash a weaker hash", () => {
    expect(DEFAULT_HASH_COST).toEqual({
      cost: 32768,
      blockSize: 8,
      parallelization: 3,
    });
    const strong = createSecretHasher();
    const weak = createSecretHasher({
      cost: 2,
      blockSize: 1,
      parallelization: 1,
    });
    const stored = weak.hash("parola");
    expect(strong.verify("parola", stored)).toBe(true);
    expect(strong.needsRehash(stored)).toBe(true);
    const made = strong.hash("parola");
    expect(made.startsWith("scrypt$32768$8$3$")).toBe(true);
    expect(weak.needsRehash(made)).toBe(false);
    expect(
      createSecretHasher({
        cost: 2,
        blockSize: 2,
        parallelization: 1,
      }).needsRehash(stored)
    ).toBe(true);
    expect(
      createSecretHasher({
        cost: 2,
        blockSize: 1,
        parallelization: 2,
      }).needsRehash(stored)
    ).toBe(true);
  });

  test("should never match a malformed or out-of-bounds stored value", () => {
    const hasher = createSecretHasher({
      cost: 2,
      blockSize: 1,
      parallelization: 1,
    });
    const parts = hasher.hash("x").split("$");
    const salt = String(parts[4]);
    const hash = String(parts[5]);
    const stored = (n: string, r: string, p: string, s = salt, h = hash) =>
      ["scrypt", n, r, p, s, h].join("$");
    for (const value of [
      5 as unknown as string,
      "",
      "bcrypt$2$1$1$a$b",
      "scrypt$2$1$1$x",
      stored("02", "1", "1"),
      stored("3", "1", "1"),
      stored("2097152", "1", "1"),
      stored("1048576", "4", "1"),
      stored("2", "1", "17"),
      stored("2", "1", "1", "!!"),
      stored("2", "1", "1", "AAAA"),
      stored("2", "1", "1", salt, "AAAA"),
      stored("2", "1", "1", salt, "A".repeat(88)),
    ]) {
      expect(hasher.verify("x", value)).toBe(false);
      expect(hasher.needsRehash(value)).toBe(true);
    }
  });

  test("should refuse a cost out of bounds and a random source that gives no salt", () => {
    for (const cost of [
      { cost: 3 },
      { cost: 1 },
      { cost: 2 ** 21 },
      { blockSize: 0 },
      { cost: 2 ** 20, blockSize: 4 },
      { parallelization: 0 },
      { parallelization: 17 },
    ])
      expect(() => createSecretHasher(cost)).toThrow(RangeError);
    const broken = createSecretHasher({
      cost: 2,
      blockSize: 1,
      parallelization: 1,
      random: () => new Uint8Array(4),
    });
    expect(() => broken.hash("x")).toThrow(TypeError);
  });
});
