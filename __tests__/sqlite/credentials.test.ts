import { describe, expect, test } from "vitest";

import {
  ADMIN_PASSWORD,
  DIMENSIONS,
  openWithUsers,
  PERMISSIONS,
} from "../support/db";
import { createSecretHasher } from "../../lib/node";
import { builtinRoleId, createAccessStore } from "../../lib/sqlite";

const MINUTE = 60_000;

describe("sign-in", () => {
  test("should sign a user in by a folded code and journal it", () => {
    const { store, db, techId } = openWithUsers();
    const signed = store.signIn({ code: "ali", secret: "1234" });
    expect(signed).toMatchObject({
      ok: true,
      user: {
        id: techId,
        code: "ALI",
        roleName: "Teknisyen",
        isAdmin: false,
        permissions: ["service.workorder.read"],
        limitedDimensions: ["technician"],
        scopes: {},
        hasSecret: true,
        hasRecoveryKey: false,
      },
    });
    expect(store.users.get(techId)?.lastSignInAt).not.toBeNull();
    expect(
      db
        .prepare(
          "SELECT actor_user_id AS actor FROM data_journal WHERE changes LIKE '%access.sign_in\"%'"
        )
        .get()
    ).toEqual({ actor: techId });
  });

  test("should refuse an unknown, passive or secretless user with the shared codes", () => {
    const { store, db, techId } = openWithUsers();
    expect(store.signIn({ code: "NOBODY", secret: "1" })).toEqual({
      ok: false,
      code: "NOT_FOUND",
      reason: null,
      message: "Bu kodla kayıtlı bir kullanıcı yok.",
      retryAfterSeconds: null,
      attemptsLeft: null,
    });
    expect(store.signIn({ code: " ", secret: "1" })).toMatchObject({
      code: "NOT_FOUND",
    });
    db.prepare("UPDATE access_user SET secret_hash = NULL WHERE id = ?").run(
      techId
    );
    expect(store.signIn({ code: "ALI", secret: "1234" })).toMatchObject({
      code: "WRONG_STATUS",
      reason: "no_secret",
      message:
        "Ali Demir bu bilgisayarda henüz PIN belirlemedi; önce PIN belirleyip öyle giriş yapın.",
    });
    db.prepare("UPDATE access_user SET status = 'passive' WHERE id = ?").run(
      techId
    );
    expect(store.signIn({ code: "ALI", secret: "1234" })).toMatchObject({
      code: "WRONG_STATUS",
      reason: "passive",
      message: "Ali Demir pasif; giriş için bir yönetici etkinleştirmeli.",
    });
  });

  test("should count wrong secrets, then wait longer each time, even for the right one", () => {
    const { store, techId, advance } = openWithUsers();
    for (let left = 4; left >= 1; left -= 1)
      expect(store.signIn({ code: "ALI", secret: "0000" })).toMatchObject({
        code: "INVALID",
        reason: "wrong_secret",
        attemptsLeft: left,
        message: `PIN yanlış. ${String(left)} deneme hakkınız kaldı.`,
      });
    expect(
      store.signIn({ code: "ALI", secret: 5 as unknown as string })
    ).toMatchObject({
      code: "BLOCKED",
      reason: "too_many_attempts",
      retryAfterSeconds: 30,
      message: "PIN 5 kez yanlış girildi. 30 saniye sonra yeniden deneyin.",
    });
    expect(store.users.get(techId)?.lockedUntil).not.toBeNull();
    expect(store.signIn({ code: "ALI", secret: "1234" })).toMatchObject({
      code: "BLOCKED",
      message: "Çok sayıda yanlış deneme. 30 saniye sonra yeniden deneyin.",
    });
    advance(MINUTE);
    expect(store.signIn({ code: "ALI", secret: "0000" })).toMatchObject({
      retryAfterSeconds: 60,
    });
    advance(2 * MINUTE);
    expect(store.signIn({ code: "ALI", secret: "1234" }).ok).toBe(true);
    // The count starts again after a right secret.
    expect(store.signIn({ code: "ALI", secret: "0000" })).toMatchObject({
      attemptsLeft: 4,
    });
  });

  test("should make a hash of a lower cost again after a right secret", () => {
    const { store, db, data, adminId } = openWithUsers();
    const before = db
      .prepare("SELECT secret_hash AS hash FROM access_user WHERE id = ?")
      .get(adminId) as { hash: string };
    expect(before.hash.startsWith("scrypt$2$1$1$")).toBe(true);
    const stronger = createAccessStore(data, {
      permissions: PERMISSIONS,
      dimensions: DIMENSIONS,
      hasher: createSecretHasher({
        cost: 4,
        blockSize: 1,
        parallelization: 1,
      }),
    });
    expect(stronger.signIn({ code: "AYSE", secret: ADMIN_PASSWORD }).ok).toBe(
      true
    );
    const after = db
      .prepare("SELECT secret_hash AS hash FROM access_user WHERE id = ?")
      .get(adminId) as { hash: string };
    expect(after.hash.startsWith("scrypt$4$1$1$")).toBe(true);
    // The old store still verifies the stronger hash: the cost travels with it.
    expect(store.signIn({ code: "AYSE", secret: ADMIN_PASSWORD }).ok).toBe(
      true
    );
  });

  test("should describe the session: users on, tiles, the user, the keys and the opening", () => {
    const { store, techId, adminId } = openWithUsers();
    const info = store.session(techId);
    expect(info).toMatchObject({
      enabled: true,
      hasRecoveryKey: false,
      opening: false,
      user: { id: techId },
    });
    expect(info.tiles.map((tile) => tile.code)).toEqual(["ALI", "AYSE"]);
    expect(store.session(null).user).toBeNull();
    store.recovery.create({ userId: adminId });
    store.opening.set({ password: "acilis-123" });
    expect(store.session(null)).toMatchObject({
      hasRecoveryKey: true,
      opening: true,
    });
    store.users.save({
      id: techId,
      version: 1,
      name: "Ali Demir",
      code: "ALI",
      roleId: builtinRoleId("technician"),
      secretKind: "pin",
      status: "passive",
    });
    expect(store.session(techId).user).toBeNull();
  });
});

describe("one's own secret", () => {
  test("should change it with the current one, never to the same", () => {
    const { store, techId } = openWithUsers();
    expect(() =>
      store.changeOwnSecret({
        userId: techId,
        current: "1234",
        next: 9 as unknown as string,
      })
    ).toThrow(TypeError);
    expect(
      store.changeOwnSecret({ userId: "x", current: "1234", next: "5678" })
    ).toMatchObject({ code: "NOT_FOUND" });
    expect(
      store.changeOwnSecret({ userId: techId, current: "9999", next: "5678" })
    ).toMatchObject({ reason: "wrong_secret" });
    expect(
      store.changeOwnSecret({ userId: techId, current: "1234", next: "12" })
    ).toMatchObject({ code: "INVALID", reason: null });
    expect(
      store.changeOwnSecret({ userId: techId, current: "1234", next: "1234" })
    ).toMatchObject({ message: "Yeni PIN eskisiyle aynı olmasın." });
    expect(
      store.changeOwnSecret({ userId: techId, current: "1234", next: "5678" })
    ).toEqual({ ok: true, message: "PIN değiştirildi." });
    expect(store.signIn({ code: "ALI", secret: "5678" }).ok).toBe(true);
  });
});

describe("a new computer", () => {
  const withoutSecrets = () => {
    const opened = openWithUsers();
    opened.db.prepare("UPDATE access_user SET secret_hash = NULL").run();
    return opened;
  };

  test("should let an administrator set the first password with no approval", () => {
    const { store, db, adminId } = withoutSecrets();
    expect(() =>
      store.claimSecret({ code: "AYSE", secret: 5 as unknown as string })
    ).toThrow(TypeError);
    expect(store.claimSecret({ code: "NOBODY", secret: "x" })).toMatchObject({
      code: "NOT_FOUND",
    });
    expect(store.claimSecret({ code: "ALI", secret: "4321" })).toMatchObject({
      code: "FORBIDDEN",
      message:
        "Bu bilgisayarda önce bir yönetici kendi parolasını belirlemeli; diğer kullanıcılar onun onayıyla belirler.",
    });
    expect(store.claimSecret({ code: "AYSE", secret: "short" })).toMatchObject({
      code: "INVALID",
      message: "Parola en az 8 karakter olmalı.",
    });
    expect(store.claimSecret({ code: "AYSE", secret: "yeni-parola" })).toEqual({
      ok: true,
      message: "Parola belirlendi; giriş yapabilirsiniz.",
    });
    expect(store.claimSecret({ code: "AYSE", secret: "x" })).toMatchObject({
      code: "CONFLICT",
      reason: "secret_set",
    });
    expect(
      db
        .prepare(
          "SELECT actor_user_id AS actor, changes FROM data_journal WHERE changes LIKE '%secret_claimed%'"
        )
        .get()
    ).toEqual({
      actor: adminId,
      changes: JSON.stringify({
        approver: null,
        event: "access.secret_claimed",
      }),
    });
  });

  test("should ask an administrator's approval for every later secret", () => {
    const { store, db, adminId, techId } = withoutSecrets();
    store.claimSecret({ code: "AYSE", secret: "yeni-parola" });
    expect(store.claimSecret({ code: "ALI", secret: "4321" })).toMatchObject({
      code: "FORBIDDEN",
      message:
        "Bu bilgisayarda PIN belirlemek için bir yöneticinin onayı gerekiyor: yönetici kendi kodunu ve parolasını yazsın.",
    });
    expect(
      store.claimSecret({
        code: "ALI",
        secret: "4321",
        approver: { code: "NOBODY", secret: "x" },
      })
    ).toMatchObject({ code: "NOT_FOUND" });
    expect(
      store.claimSecret({
        code: "ALI",
        secret: "4321",
        approver: { code: "AYSE", secret: "yanlis-parola" },
      })
    ).toMatchObject({ reason: "wrong_secret", attemptsLeft: 4 });
    // Banu is active with a password but not an administrator.
    store.users.save({
      name: "Banu",
      code: "BANU",
      roleId: builtinRoleId("counter"),
      secretKind: "password",
      secret: "banu-parola",
    });
    expect(
      store.claimSecret({
        code: "ALI",
        secret: "4321",
        approver: { code: "BANU", secret: "banu-parola" },
      })
    ).toMatchObject({
      code: "FORBIDDEN",
      message: "Onay veren kullanıcı etkin bir yönetici değil.",
    });
    expect(
      store.claimSecret({
        code: "ALI",
        secret: "4321",
        approver: { code: "ayse", secret: "yeni-parola" },
      }).ok
    ).toBe(true);
    expect(
      db
        .prepare(
          "SELECT changes FROM data_journal WHERE row_id = ? AND changes LIKE '%secret_claimed%'"
        )
        .get(techId)
    ).toEqual({
      changes: JSON.stringify({
        approver: adminId,
        event: "access.secret_claimed",
      }),
    });
    db.prepare("UPDATE access_user SET status = 'passive' WHERE id = ?").run(
      techId
    );
    expect(store.claimSecret({ code: "ALI", secret: "4321" })).toMatchObject({
      reason: "passive",
    });
  });
});

describe("users off", () => {
  test("should make every active user passive with an administrator's password", () => {
    const { store, adminId, techId } = openWithUsers();
    expect(store.disableAll({ userId: "x", password: "x" })).toMatchObject({
      code: "NOT_FOUND",
    });
    expect(
      store.disableAll({ userId: techId, password: "1234" })
    ).toMatchObject({
      code: "FORBIDDEN",
      message: "Kullanıcıları yalnızca bir yönetici kapatabilir.",
    });
    expect(
      store.disableAll({ userId: adminId, password: "yanlis" })
    ).toMatchObject({ reason: "wrong_secret" });
    expect(
      store.disableAll({ userId: adminId, password: ADMIN_PASSWORD })
    ).toEqual({
      ok: true,
      message:
        "Kullanıcılar kapatıldı. Program artık giriş istemiyor; kullanıcılar ve geçmiş yerinde duruyor.",
    });
    expect(store.users.isEnabled()).toBe(false);
    expect(store.users.list().map((user) => user.status)).toEqual([
      "passive",
      "passive",
    ]);
    // Users come back with an administrator made active with a new password.
    expect(
      store.users.save({
        id: adminId,
        version: 2,
        name: "Ayşe Yılmaz",
        code: "AYSE",
        roleId: builtinRoleId("admin"),
        secretKind: "password",
        secret: "yeniden-acik",
      }).status
    ).toBe("active");
  });

  test("should ask a new password to turn users back on", () => {
    const { store, adminId } = openWithUsers();
    store.disableAll({ userId: adminId, password: ADMIN_PASSWORD });
    expect(() =>
      store.users.save({
        id: adminId,
        version: 2,
        name: "Ayşe Yılmaz",
        code: "AYSE",
        roleId: builtinRoleId("admin"),
        secretKind: "password",
        secret: null,
      })
    ).toThrow(
      "Kullanıcıları yeniden açmak için bu yöneticiye yeni bir parola belirleyin."
    );
  });
});

describe("the recovery key", () => {
  test("should make a key once, a new one with the password", () => {
    const { store, adminId, techId } = openWithUsers();
    expect(store.recovery.status()).toEqual({
      enabled: true,
      admins: [
        {
          id: adminId,
          name: "Ayşe Yılmaz",
          code: "AYSE",
          hasRecoveryKey: false,
        },
      ],
    });
    expect(store.recovery.create({ userId: "x" })).toMatchObject({
      code: "NOT_FOUND",
    });
    expect(store.recovery.create({ userId: techId })).toMatchObject({
      code: "FORBIDDEN",
      message: "Kurtarma anahtarını yalnızca etkin bir yönetici oluşturabilir.",
    });
    const first = store.recovery.create({ userId: adminId });
    expect(first.ok && first.key).toMatch(/^([0-9A-Z]{5}-){5}[0-9A-Z]{5}$/);
    expect(store.users.get(adminId)?.hasRecoveryKey).toBe(true);
    expect(store.recovery.create({ userId: adminId })).toMatchObject({
      code: "INVALID",
      message: "Yeni anahtar için yönetici parolanızı yazın.",
    });
    expect(
      store.recovery.create({ userId: adminId, password: "" })
    ).toMatchObject({ code: "INVALID" });
    expect(
      store.recovery.create({ userId: adminId, password: "yanlis" })
    ).toMatchObject({ reason: "wrong_secret" });
    const second = store.recovery.create({
      userId: adminId,
      password: ADMIN_PASSWORD,
    });
    expect(second.ok).toBe(true);
    expect(second.ok && first.ok && second.key !== first.key).toBe(true);
  });

  test("should set a new password with the key, offline, and spend the key", () => {
    const { store, db, adminId, techId, advance } = openWithUsers();
    const made = store.recovery.create({ userId: adminId });
    if (!made.ok) throw new Error("no key");
    expect(() =>
      store.recovery.recover({
        userId: adminId,
        key: made.key,
        secret: 5 as unknown as string,
      })
    ).toThrow(TypeError);
    expect(
      store.recovery.recover({ userId: techId, key: made.key, secret: "x" })
    ).toMatchObject({
      code: "FORBIDDEN",
      message: "Bu kullanıcı etkin bir yönetici değil.",
    });
    expect(
      store.recovery.recover({
        userId: adminId,
        key: made.key,
        secret: "short",
      })
    ).toMatchObject({ code: "INVALID", reason: null });
    // Wrong keys count for the installation, then wait.
    for (let left = 4; left >= 1; left -= 1)
      expect(
        store.recovery.recover({
          userId: adminId,
          key:
            left === 1
              ? (7 as unknown as string)
              : "AAAAA-AAAAA-AAAAA-AAAAA-AAAAA-AAAAA",
          secret: "yeni-parola-1",
        })
      ).toMatchObject({
        code: "INVALID",
        reason: "wrong_key",
        attemptsLeft: left,
      });
    expect(
      store.recovery.recover({
        userId: adminId,
        key: "kısa",
        secret: "yeni-parola-1",
      })
    ).toMatchObject({
      code: "BLOCKED",
      retryAfterSeconds: 30,
      message: "Anahtar 5 kez yanlış girildi. 30 saniye sonra yeniden deneyin.",
    });
    expect(
      store.recovery.recover({
        userId: adminId,
        key: made.key,
        secret: "yeni-parola-1",
      })
    ).toMatchObject({
      code: "BLOCKED",
      message:
        "Çok sayıda yanlış anahtar denendi. 30 saniye sonra yeniden deneyin.",
    });
    advance(MINUTE);
    expect(
      store.recovery.recover({
        userId: adminId,
        key: made.key.toLowerCase().replaceAll("-", " "),
        secret: "yeni-parola-1",
      })
    ).toEqual({
      ok: true,
      message:
        "Yönetici parolası yenilendi. Kullanılan anahtar artık geçmez; hemen yeni bir anahtar oluşturun.",
    });
    expect(store.signIn({ code: "AYSE", secret: "yeni-parola-1" }).ok).toBe(
      true
    );
    expect(
      store.recovery.recover({
        userId: adminId,
        key: made.key,
        secret: "yeni-parola-2",
      })
    ).toMatchObject({ code: "NOT_FOUND", reason: "no_key" });
    expect(
      db.prepare("SELECT COUNT(*) AS n FROM access_attempt").get()
    ).toEqual({ n: 0 });
  });

  test("should turn an administrator who signs in with a PIN to a password", () => {
    const { store, adminId } = openWithUsers();
    store.users.save({
      id: adminId,
      version: 1,
      name: "Ayşe Yılmaz",
      code: "AYSE",
      roleId: builtinRoleId("admin"),
      secretKind: "pin",
      secret: "2468",
    });
    const made = store.recovery.create({ userId: adminId });
    if (!made.ok) throw new Error("no key");
    expect(
      store.recovery.recover({
        userId: adminId,
        key: made.key,
        secret: "yeni-parola-1",
      }).ok
    ).toBe(true);
    expect(store.users.get(adminId)?.secretKind).toBe("password");
  });

  test("should refuse a recovery while users are off", () => {
    const { store, adminId } = openWithUsers();
    store.disableAll({ userId: adminId, password: ADMIN_PASSWORD });
    expect(
      store.recovery.recover({ userId: adminId, key: "x", secret: "x" })
    ).toMatchObject({
      code: "WRONG_STATUS",
      reason: "users_off",
      message: "Kullanıcılar kapalı; program parola sormuyor.",
    });
  });
});
