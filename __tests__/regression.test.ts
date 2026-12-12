import { describe, expect, test } from "vitest";

import { createSecretHasher } from "../lib/node";

// Each test is named after a fault the 0.1.2 archive had, and fails when its fix is reverted.
describe("1.0.0", () => {
  test("should hash and verify at a small scrypt cost instead of running out of maxmem", () => {
    // maxmem was 256 · N · r: below OpenSSL's 128 · r · (N + 2) + 128 · r · p at a small N.
    const hasher = createSecretHasher({
      cost: 2,
      blockSize: 1,
      parallelization: 1,
    });
    const stored = hasher.hash("parola");
    expect(hasher.verify("parola", stored)).toBe(true);
  });

  test("should answer false, not throw, for an in-bounds stored hash of a high parallelization", () => {
    const hasher = createSecretHasher({
      cost: 2,
      blockSize: 1,
      parallelization: 1,
    });
    const parts = hasher.hash("x").split("$");
    const stored = ["scrypt", "2", "1", "16", parts[4], parts[5]].join("$");
    expect(hasher.verify("x", stored)).toBe(false);
  });
});
