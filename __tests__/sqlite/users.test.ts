import { describe, expect, test } from "vitest";

import { openStore, openWithUsers, recordId } from "../support/db";
import { refusal } from "../support/refusal";
import { builtinRoleId } from "../../lib/sqlite";

const ADMIN = builtinRoleId("admin");
const TECH = builtinRoleId("technician");

describe("users", () => {
  test("should make the first user an active administrator with a password", () => {
    const { store } = openStore();
    expect(store.users.isEnabled()).toBe(false);
    expect(
      refusal(() =>
        store.users.save({
          name: "Ali",
          code: "ALI",
          roleId: TECH,
          secretKind: "pin",
          secret: "1234",
        })
      )
    ).toEqual({
      code: "INVALID",
      message:
        "İlk kullanıcı parolası olan bir yönetici olmalı; programın anahtarı onda durur.",
      fields: ["roleId", "secretKind"],
      details: {},
    });
    expect(
      refusal(() =>
        store.users.save({
          name: "Ali",
          code: "ALI",
          roleId: TECH,
          secretKind: "password",
          secret: "parola123",
        })
      ).fields
    ).toEqual(["roleId"]);
    expect(
      refusal(() =>
        store.users.save({
          name: "Ali",
          code: "ALI",
          roleId: ADMIN,
          secretKind: "pin",
          secret: "1234",
        })
      ).fields
    ).toEqual(["secretKind"]);
    expect(
      refusal(() =>
        store.users.save({
          name: "Ali",
          code: "ALI",
          roleId: ADMIN,
          secretKind: "password",
          secret: "parola123",
          status: "passive",
        })
      )
    ).toMatchObject({
      message: "İlk kullanıcı etkin olmalı.",
      fields: ["status"],
    });
    const admin = store.users.save({
      name: "Ayşe",
      code: "ayse",
      roleId: ADMIN,
      secretKind: "password",
      secret: "parola123",
    });
    expect(admin).toMatchObject({
      code: "ayse",
      roleName: "Yönetici",
      isAdmin: true,
      status: "active",
      hasSecret: true,
      lastSignInAt: null,
      lockedUntil: null,
      hasRecoveryKey: false,
      scopes: {},
      version: 1,
    });
    expect(store.users.isEnabled()).toBe(true);
  });

  test("should refuse a bad name, code, role, kind, status or secret", () => {
    const { store, techId } = openWithUsers();
    const base = {
      name: "Can",
      code: "CAN",
      roleId: TECH,
      secretKind: "pin" as const,
      secret: "1234",
    };
    for (const name of [" ", "x".repeat(81), 4 as unknown as string])
      expect(refusal(() => store.users.save({ ...base, name })).fields).toEqual(
        ["name"]
      );
    for (const code of ["", "CAN CAN", "ABCDEFGHIJKLM"])
      expect(refusal(() => store.users.save({ ...base, code })).fields).toEqual(
        ["code"]
      );
    expect(
      refusal(() => store.users.save({ ...base, code: "ali" }))
    ).toMatchObject({
      message: 'Bu kod "Ali Demir" kullanıcısında kayıtlı.',
      fields: ["code"],
    });
    expect(
      refusal(() => store.users.save({ ...base, roleId: recordId(7) })).fields
    ).toEqual(["roleId"]);
    expect(() =>
      store.users.save({ ...base, secretKind: "face" as "pin" })
    ).toThrow(TypeError);
    expect(() =>
      store.users.save({ ...base, status: "gone" as "active" })
    ).toThrow(TypeError);
    expect(
      refusal(() => store.users.save({ ...base, secret: null }))
    ).toMatchObject({ message: "Bir PIN belirleyin.", fields: ["secret"] });
    expect(
      refusal(() =>
        store.users.save({ ...base, secretKind: "password", secret: undefined })
      )
    ).toMatchObject({ message: "Bir parola belirleyin.", fields: ["secret"] });
    expect(
      refusal(() => store.users.save({ ...base, secret: "12" }))
    ).toMatchObject({
      message: "PIN 4 ile 8 arasında rakamdan oluşmalı.",
      fields: ["secret"],
    });
    // Changing the kind asks for the new secret.
    expect(
      refusal(() =>
        store.users.save({
          ...base,
          id: techId,
          version: 1,
          code: "ALI",
          secretKind: "password",
          secret: null,
        })
      ).fields
    ).toEqual(["secret"]);
    expect(
      refusal(() => store.users.save({ ...base, id: recordId(8), version: 1 }))
    ).toMatchObject({ code: "NOT_FOUND" });
    expect(() =>
      store.users.save({ ...base, id: techId, code: "ALI", secret: null })
    ).toThrow(TypeError);
  });

  test("should keep one active administrator at least", () => {
    const { store, adminId, setActor } = openWithUsers();
    expect(
      refusal(() =>
        store.users.save({
          id: adminId,
          version: 1,
          name: "Ayşe Yılmaz",
          code: "AYSE",
          roleId: TECH,
          secretKind: "password",
          secret: null,
        })
      )
    ).toEqual({
      code: "CONFLICT",
      message:
        "Bu, programdaki son etkin yönetici. Önce başka bir kullanıcıyı yönetici yapın.",
      fields: [],
      details: { reason: "last_admin" },
    });
    expect(refusal(() => store.users.remove(adminId, 1))).toMatchObject({
      code: "CONFLICT",
      message: "Bu, programdaki son etkin yönetici; silinemez.",
      details: { reason: "last_admin" },
    });
    setActor(adminId);
    expect(refusal(() => store.users.remove(adminId, 1))).toMatchObject({
      code: "CONFLICT",
      details: { reason: "self" },
    });
    const second = store.users.save({
      name: "Banu",
      code: "BANU",
      roleId: ADMIN,
      secretKind: "password",
      secret: "parola456",
    });
    // Another active administrator exists: the first may become passive.
    expect(
      store.users.save({
        id: adminId,
        version: 1,
        name: "Ayşe Yılmaz",
        code: "AYSE",
        roleId: ADMIN,
        secretKind: "password",
        status: "passive",
      }).status
    ).toBe("passive");
    expect(store.users.admins().map((admin) => admin.code)).toEqual(["BANU"]);
    expect(store.users.get(second.id)?.isAdmin).toBe(true);
    expect(refusal(() => store.users.remove(recordId(3), 1))).toMatchObject({
      code: "NOT_FOUND",
    });
  });

  test("should list active users first in Turkish order with their wait", () => {
    const { store, db, techId, now } = openWithUsers();
    store.users.save({
      name: "Çiğdem",
      code: "CIGDEM",
      roleId: TECH,
      secretKind: "pin",
      secret: "5555",
      status: "passive",
    });
    store.users.save({
      name: "Zeynep",
      code: "ZEY",
      roleId: TECH,
      secretKind: "pin",
      secret: "5555",
    });
    expect(store.users.list().map((user) => user.name)).toEqual([
      "Ali Demir",
      "Ayşe Yılmaz",
      "Zeynep",
      "Çiğdem",
    ]);
    const until = new Date(now() + 60_000).toISOString();
    db.prepare("UPDATE access_user SET locked_until = ? WHERE id = ?").run(
      until,
      techId
    );
    expect(store.users.get(techId)?.lockedUntil).toBe(until);
    db.prepare("UPDATE access_user SET locked_until = ? WHERE id = ?").run(
      "2020-01-01T00:00:00.000Z",
      techId
    );
    expect(store.users.get(techId)?.lockedUntil).toBeNull();
    expect(store.users.get(recordId(1))).toBeUndefined();
    expect(store.users.get(5 as unknown as string)).toBeUndefined();
  });

  test("should read a user whose role the file lacks as one with no permission", () => {
    const { store, db, techId } = openWithUsers();
    db.exec("PRAGMA foreign_keys = OFF");
    db.prepare("UPDATE access_user SET role_id = ? WHERE id = ?").run(
      recordId(77),
      techId
    );
    expect(store.session(techId).user).toMatchObject({
      roleName: "",
      isAdmin: false,
      permissions: [],
      limitedDimensions: [],
    });
    expect(store.users.get(techId)?.roleName).toBe("");
  });

  test("should remove a user with their scopes and their secrets on this computer", () => {
    const { store, db, techId } = openWithUsers();
    store.users.setScopes(techId, [
      { dimension: "warehouse", valueId: recordId(1) },
    ]);
    store.users.remove(techId, 1);
    expect(store.users.get(techId)).toBeUndefined();
    expect(
      db
        .prepare(
          "SELECT secret_hash, recovery_key_hash, deleted_at IS NOT NULL AS gone FROM access_user WHERE id = ?"
        )
        .get(techId)
    ).toEqual({ secret_hash: null, recovery_key_hash: null, gone: 1 });
    expect(
      db
        .prepare(
          "SELECT COUNT(*) AS n FROM access_scope_assignment WHERE user_id = ? AND deleted_at IS NULL"
        )
        .get(techId)
    ).toEqual({ n: 0 });
    // The journal names the secret's setting without its hash.
    const journal = db
      .prepare(
        "SELECT changes FROM data_journal WHERE table_name = 'access_user'"
      )
      .all()
      .map((row) => String((row as { changes: string }).changes))
      .join("\n");
    expect(journal).toContain("access.secret_set");
    expect(journal).not.toContain("scrypt$");
  });

  test("should replace a user's scopes and give back a removed one as the same row", () => {
    const { store, db, techId } = openWithUsers();
    expect(
      store.users.setScopes(techId, [
        { dimension: "warehouse", valueId: recordId(2) },
        { dimension: "warehouse", valueId: recordId(1) },
        { dimension: "technician", valueId: recordId(5) },
      ])
    ).toEqual({
      technician: [recordId(5)],
      warehouse: [recordId(1), recordId(2)],
    });
    expect(
      store.users.setScopes(techId, [
        { dimension: "warehouse", valueId: recordId(1) },
      ])
    ).toEqual({ warehouse: [recordId(1)] });
    store.users.setScopes(techId, [
      { dimension: "warehouse", valueId: recordId(1) },
      { dimension: "warehouse", valueId: recordId(2) },
    ]);
    expect(
      db.prepare("SELECT COUNT(*) AS n FROM access_scope_assignment").get()
    ).toEqual({ n: 3 });
    expect(
      refusal(() =>
        store.users.setScopes(techId, [
          { dimension: "planet", valueId: recordId(1) },
        ])
      )
    ).toMatchObject({
      message: "Bilinmeyen yetki kapsamı: planet.",
      fields: ["scopes"],
    });
    expect(
      refusal(() =>
        store.users.setScopes(techId, [
          { dimension: "warehouse", valueId: "ana-depo" },
        ])
      )
    ).toMatchObject({
      message: "Yetki kapsamındaki kayıt geçersiz.",
      fields: ["scopes"],
    });
    expect(() => store.users.setScopes(techId, "x" as unknown as [])).toThrow(
      TypeError
    );
    expect(refusal(() => store.users.setScopes(recordId(9), []))).toMatchObject(
      { code: "NOT_FOUND" }
    );
    expect(store.session(techId).user?.limitedDimensions).toEqual([
      "technician",
    ]);
  });
});
