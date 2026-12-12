import { DataError, ServiceError } from "@handijitcom/data";
import { describe, expect, test } from "vitest";

import {
  AccessError,
  ALL_DOMAINS,
  checkSecret,
  createConfirmations,
  createRedactor,
  DEFAULT_SECRET_POLICY,
  DEFAULT_THROTTLE,
  definePermissions,
  isAccessError,
  isDateLocked,
  isLockDate,
  isPeriodDomain,
  isSecretKind,
  isUserCode,
  lockedThrough,
  newRecoveryKey,
  normalizeRecoveryKey,
  RECOVERY_KEY_ALPHABET,
  RECOVERY_KEY_LETTERS,
  resolveSecretPolicy,
  resolveThrottle,
  throttleDelay,
  USER_CODE_PATTERN,
} from "../../lib/index";

describe("secrets", () => {
  test("should check a PIN and a password against the policy", () => {
    expect(checkSecret("pin", "1234")).toBeNull();
    expect(checkSecret("pin", "12a4")).toBe(
      "PIN 4 ile 8 arasında rakamdan oluşmalı."
    );
    expect(checkSecret("password", "kısa")).toBe(
      "Parola en az 8 karakter olmalı."
    );
    // Characters, not UTF-16 units: eight emoji are eight characters.
    expect(checkSecret("password", "😀".repeat(8))).toBeNull();
    expect(checkSecret("password", "x".repeat(257))).toBe(
      "Parola en çok 256 karakter olabilir."
    );
    expect(
      checkSecret("pin", "123456", {
        policy: resolveSecretPolicy({ pin: /^\d{6}$/ }),
        texts: { secret: { pin: "Altı rakam." } },
      })
    ).toBeNull();
    expect(
      checkSecret("pin", "1234", {
        policy: resolveSecretPolicy({ pin: /^\d{6}$/ }),
        texts: { secret: { pin: "Altı rakam." } },
      })
    ).toBe("Altı rakam.");
  });

  test("should take the default for every unsound policy field", () => {
    expect(resolveSecretPolicy()).toEqual(DEFAULT_SECRET_POLICY);
    expect(
      resolveSecretPolicy({
        pin: /\d/g,
        passwordMin: -1,
        passwordMax: 1.5,
      })
    ).toEqual(DEFAULT_SECRET_POLICY);
    expect(resolveSecretPolicy({ pin: /\d/y }).pin).toBe(
      DEFAULT_SECRET_POLICY.pin
    );
    expect(
      resolveSecretPolicy({ passwordMin: 12, passwordMax: 10 })
    ).toMatchObject({ passwordMin: 12, passwordMax: 256 });
    expect(
      resolveSecretPolicy({ passwordMin: 300, passwordMax: 10 })
    ).toMatchObject({ passwordMax: 300 });
  });

  test("should know a secret kind and a user code", () => {
    expect(isSecretKind("pin")).toBe(true);
    expect(isSecretKind("password")).toBe(true);
    expect(isSecretKind("face")).toBe(false);
    expect(isSecretKind(1)).toBe(false);
    expect(isUserCode("ÇAĞRI1")).toBe(true);
    expect(isUserCode("ab cd")).toBe(false);
    expect(isUserCode(12)).toBe(false);
    expect(USER_CODE_PATTERN.test("x".repeat(13))).toBe(false);
  });
});

describe("the throttle", () => {
  test("should wait after five tries, doubling up to fifteen minutes", () => {
    expect([0, 4, 5, 6, 7, 10, 60].map((n) => throttleDelay(n))).toEqual([
      0, 0, 30_000, 60_000, 120_000, 900_000, 900_000,
    ]);
    expect(throttleDelay(Number.NaN)).toBe(0);
    expect(throttleDelay(10_000)).toBe(900_000);
    expect(resolveThrottle()).toEqual(DEFAULT_THROTTLE);
    expect(
      resolveThrottle({ maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 10 })
    ).toEqual({ maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 1000 });
    expect(
      resolveThrottle({ maxAttempts: 0, baseDelayMs: Number.NaN })
    ).toEqual(DEFAULT_THROTTLE);
  });
});

describe("the recovery key", () => {
  test("should make 30 letters of Crockford's base 32 in groups of five", () => {
    const key = newRecoveryKey();
    expect(key).toMatch(/^([0-9A-HJKMNP-TV-Z]{5}-){5}[0-9A-HJKMNP-TV-Z]{5}$/);
    const fixed = newRecoveryKey({
      random: (bytes) => {
        bytes.forEach((_, index) => {
          bytes[index] = index * 9;
        });
      },
    });
    expect(fixed.replaceAll("-", "")).toHaveLength(RECOVERY_KEY_LETTERS);
    expect(fixed.startsWith("09J")).toBe(true);
    expect(RECOVERY_KEY_ALPHABET).toHaveLength(32);
  });

  test("should read a typed key loosely and refuse what cannot be one", () => {
    const key = "7K3QD-ABCDE-FGHJK-MNPQR-STVWX-YZ012";
    expect(normalizeRecoveryKey(key)).toBe(key.replaceAll("-", ""));
    expect(normalizeRecoveryKey("7k3qd abcde fghjk mnpqr stvwx yz012")).toBe(
      key.replaceAll("-", "")
    );
    expect(
      normalizeRecoveryKey("O".repeat(15) + "İiLl".repeat(3) + "1".repeat(3))
    ).toBe("0".repeat(15) + "1".repeat(15));
    expect(normalizeRecoveryKey("short")).toBeNull();
    expect(normalizeRecoveryKey("U".repeat(30))).toBeNull();
    expect(normalizeRecoveryKey(5 as unknown as string)).toBeNull();
  });
});

describe("the period lock's rule", () => {
  test("should close a day on or before the latest of the domain's and every domain's lock", () => {
    const locks = [
      { domain: "workorder", lockedThrough: "2026-10-31" },
      { domain: ALL_DOMAINS, lockedThrough: "2026-09-30" },
      { domain: "treasury", lockedThrough: "2026-12-31" },
    ];
    expect(lockedThrough(locks, "workorder")).toBe("2026-10-31");
    expect(lockedThrough(locks, "stock")).toBe("2026-09-30");
    expect(lockedThrough([], "stock")).toBeNull();
    expect(
      lockedThrough(
        [
          { domain: ALL_DOMAINS, lockedThrough: "2026-11-30" },
          { domain: "workorder", lockedThrough: "2026-10-31" },
        ],
        "workorder"
      )
    ).toBe("2026-11-30");
    expect(isDateLocked("2026-10-31", "2026-10-31")).toBe(true);
    expect(isDateLocked("2026-11-01", "2026-10-31")).toBe(false);
    expect(isDateLocked("2026-11-01", null)).toBe(false);
    expect(isLockDate("2026-02-28")).toBe(true);
    expect(isLockDate("2026-02-30")).toBe(false);
    expect(isLockDate("0000-01-01")).toBe(false);
    expect(isPeriodDomain("*")).toBe(true);
    expect(isPeriodDomain("paket_lastik")).toBe(true);
    expect(isPeriodDomain("Belge")).toBe(false);
    expect(isPeriodDomain(1)).toBe(false);
  });
});

describe("confirmations", () => {
  test("should hold a purpose until it ends, be spent once and forgotten", () => {
    let now = Date.parse("2026-12-01T09:00:00.000Z");
    const confirmations = createConfirmations({ minutes: 2, now: () => now });
    expect(confirmations.holds("records.delete")).toBe(false);
    expect(confirmations.grant("records.delete")).toEqual({
      purpose: "records.delete",
      expiresAt: "2026-12-01T09:02:00.000Z",
    });
    expect(confirmations.holds("records.delete")).toBe(true);
    expect(confirmations.use("records.delete")).toBe(true);
    expect(confirmations.use("records.delete")).toBe(false);
    confirmations.grant("records.delete", "2026-12-01T09:00:30.000Z");
    now += 31_000;
    expect(confirmations.holds("records.delete")).toBe(false);
    confirmations.grant("a.b");
    confirmations.grant("c.d");
    confirmations.revoke("a.b");
    expect(confirmations.holds("a.b")).toBe(false);
    expect(confirmations.holds("c.d")).toBe(true);
    confirmations.revoke();
    expect(confirmations.holds("c.d")).toBe(false);
    expect(() => confirmations.grant("a.b", "yarın")).toThrow(TypeError);
    expect(() => confirmations.holds("Bad")).toThrow(TypeError);
    expect(() => confirmations.revoke("Bad")).toThrow(TypeError);
    for (const minutes of [0, 61, 1.5])
      expect(() => createConfirmations({ minutes })).toThrow(TypeError);
    expect(createConfirmations().grant("a.b").expiresAt).toMatch(/Z$/);
  });
});

describe("redaction", () => {
  const registry = definePermissions([
    { key: "stock.cost.read", label: "Maliyet" },
    { key: "party.debt.read", label: "Borç" },
  ]);
  const redactor = createRedactor(
    [
      { permission: "stock.cost.read", fields: ["avgCost4", "unitPrice"] },
      { permission: "party.debt.read", fields: ["debt"], omit: true },
    ],
    { permissions: registry }
  );

  test("should blank or omit what a role may not see, at any depth", () => {
    const answer = {
      id: "p1",
      avgCost4: 1250,
      unitPrice: "12,50",
      debt: 100,
      nested: [{ avgCost4: 5n, flag: true, debt: 1, at: new Date(0) }],
      when: new Date(0),
      bare: Object.assign(Object.create(null), { unitPrice: false, other: {} }),
    };
    expect(redactor.hiddenFields(null).size).toBe(0);
    expect([...redactor.hiddenFields(new Set(["stock.cost.read"]))]).toEqual([
      "debt",
    ]);
    expect(redactor.redact(answer, null)).toBe(answer);
    expect(
      redactor.redact(answer, new Set(["stock.cost.read", "party.debt.read"]))
    ).toBe(answer);
    const hidden = redactor.redact(answer, new Set());
    expect(hidden).toEqual({
      id: "p1",
      avgCost4: 0,
      unitPrice: "",
      nested: [{ avgCost4: 0n, flag: true, at: new Date(0) }],
      when: new Date(0),
      bare: Object.assign(Object.create(null), { unitPrice: false, other: {} }),
    });
    expect(Object.getPrototypeOf(hidden.bare)).toBeNull();
    expect(answer.avgCost4).toBe(1250);
    const blanks = redactor.redact(
      { avgCost4: { a: 1 }, unitPrice: undefined },
      new Set(["party.debt.read"])
    );
    expect(blanks).toEqual({ avgCost4: null, unitPrice: null });
    // A cycle is copied as a cycle.
    const cyclic: Record<string, unknown> = { avgCost4: 1 };
    cyclic.self = cyclic;
    const list: unknown[] = [];
    list.push(list);
    cyclic.list = list;
    const copy = redactor.redact(cyclic, new Set()) as Record<string, unknown>;
    expect(copy.self).toBe(copy);
    expect((copy.list as unknown[])[0]).toBe(copy.list);
  });

  test("should put hidden fields back from the stored record on a save", () => {
    const stored = {
      id: "p1",
      avgCost4: 1250,
      debt: 100,
      lines: [{ id: "l1", unitPrice: 5 }, { id: "l2", unitPrice: 6 }, "loose"],
    };
    const input = {
      id: "p1",
      avgCost4: 0,
      name: "Yeni",
      lines: [
        { id: "l2", unitPrice: 0, qty: 2 },
        { id: "l3", unitPrice: 9 },
        { unitPrice: 1 },
      ],
      extra: { avgCost4: 0 },
    };
    expect(redactor.restore(input, stored, null)).toBe(input);
    expect(
      redactor.restore(
        input,
        stored,
        new Set(["stock.cost.read", "party.debt.read"])
      )
    ).toBe(input);
    expect(redactor.restore(input, stored, new Set())).toEqual({
      id: "p1",
      avgCost4: 1250,
      name: "Yeni",
      debt: 100,
      lines: [
        { id: "l2", unitPrice: 6, qty: 2 },
        { id: "l3", unitPrice: 9 },
        { unitPrice: 1 },
      ],
      extra: { avgCost4: 0 },
    });
    expect(redactor.restore([{ id: "x" }], "nope", new Set())).toEqual([
      { id: "x" },
    ]);
    expect(redactor.restore("text", stored, new Set())).toBe("text");
  });

  test("should refuse rules a program could get wrong", () => {
    expect(() => createRedactor("x" as never)).toThrow(TypeError);
    for (const rule of [
      null,
      { permission: 1, fields: [] },
      { permission: "a.b", fields: [""] },
      { permission: "a.b", fields: "x" },
      { permission: "a.b", fields: ["x"], omit: "yes" },
    ])
      expect(() => createRedactor([rule as never])).toThrow(TypeError);
    expect(() =>
      createRedactor([{ permission: "nope.read", fields: ["x"] }], {
        permissions: registry,
      })
    ).toThrow("not in the permission registry");
    expect(
      createRedactor([{ permission: "x.y", fields: ["a"] }])
        .hiddenFields(new Set())
        .has("a")
    ).toBe(true);
  });
});

describe("AccessError", () => {
  test("should be data's ServiceError with the shared codes and a reason", () => {
    const error = new AccessError("Son yönetici.", "CONFLICT", {
      details: { reason: "last_admin" },
    });
    expect(error).toBeInstanceOf(ServiceError);
    expect(error.name).toBe("AccessError");
    expect(isAccessError(error)).toBe(true);
    expect(isAccessError(new AccessError("x", "INVALID"))).toBe(true);
    expect(isAccessError(new DataError("x", "NOT_FOUND"))).toBe(false);
    expect(error.toJSON()).toMatchObject({
      name: "AccessError",
      code: "CONFLICT",
      details: { reason: "last_admin" },
    });
  });
});
