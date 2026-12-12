import type { DatabaseSync } from "node:sqlite";

import { createDataContext } from "@handijitcom/data/sqlite";
import { describe, expect, test } from "vitest";

import {
  DIMENSIONS,
  FAST_HASHER,
  openStore,
  openWithUsers,
  PERMISSIONS,
} from "../support/db";
import { refusal } from "../support/refusal";
import { builtinRoleId, createAccessStore } from "../../lib/sqlite";
import type { AccessStore } from "../../lib/sqlite";

/** A second store on the same file, as the next start of the program makes. */
const openStoreOn = (db: DatabaseSync): AccessStore =>
  createAccessStore(createDataContext(db), {
    permissions: PERMISSIONS,
    dimensions: DIMENSIONS,
    hasher: FAST_HASHER,
    roles: [
      { key: "technician", name: "Teknisyen", permissions: [] },
      { key: "counter", name: "Danışman", permissions: [] },
    ],
  });

describe("roles", () => {
  test("should make the administrator and the program's ready roles once, in order", () => {
    const { store } = openStore();
    expect(store.roles.ensureBuiltins()).toEqual({ added: 0 });
    const roles = store.roles.list();
    expect(roles.map((role) => [role.builtin, role.name])).toEqual([
      ["admin", "Yönetici"],
      ["technician", "Teknisyen"],
      ["counter", "Danışman"],
    ]);
    expect(roles[0]).toMatchObject({
      id: builtinRoleId("admin"),
      isAdmin: true,
      permissions: [...PERMISSIONS.keys],
      limitedDimensions: [],
      userCount: 0,
    });
    expect(roles[1]).toMatchObject({
      permissions: ["service.workorder.read"],
      limitedDimensions: ["technician"],
    });
    expect(roles[2]?.description).toBe("Tezgâh");
    expect(builtinRoleId("admin")).toHaveLength(36);
  });

  test("should give a ready role a free name and bring back one a sync removed", () => {
    const { store, db } = openStore({ roles: [] });
    store.roles.save({ name: "Teknisyen", permissions: [] });
    store.roles.save({ name: "Teknisyen (2)", permissions: [] });
    const later = openStoreOn(db);
    expect(later.roles.ensureBuiltins()).toEqual({ added: 2 });
    expect(later.roles.list().map((role) => role.name)).toContain(
      "Teknisyen (3)"
    );
    // A sync removed the technician role: the next start brings it back.
    const id = builtinRoleId("technician");
    db.prepare(
      "UPDATE access_role SET deleted_at = updated_at WHERE id = ?"
    ).run(id);
    expect(later.roles.get(id)).toBeUndefined();
    expect(later.roles.ensureBuiltins()).toEqual({ added: 0 });
    expect(later.roles.get(id)?.builtin).toBe("technician");
  });

  test("should add, change and remove a role with its grants", () => {
    const { store, db } = openStore();
    const role = store.roles.save({
      name: "  Muhasebe ",
      description: " Faturalar ",
      permissions: [
        "service.billing.read",
        "access.audit.read",
        "service.billing.read",
      ],
      limitedDimensions: ["warehouse"],
    });
    expect(role).toMatchObject({
      name: "Muhasebe",
      description: "Faturalar",
      builtin: null,
      isAdmin: false,
      permissions: ["access.audit.read", "service.billing.read"],
      limitedDimensions: ["warehouse"],
      version: 1,
    });
    // Left out, the limited dimensions stay; a description that is not text is empty.
    const changed = store.roles.save({
      id: role.id,
      version: 1,
      name: "Muhasebe",
      description: 5 as unknown as string,
      permissions: ["service.billing.read"],
    });
    expect(changed).toMatchObject({
      version: 2,
      description: "",
      permissions: ["service.billing.read"],
      limitedDimensions: ["warehouse"],
    });
    // A grant taken away and given again is the same row, restored.
    store.roles.save({
      id: role.id,
      version: 2,
      name: "Muhasebe",
      permissions: ["access.audit.read", "service.billing.read"],
      limitedDimensions: [],
    });
    expect(
      db
        .prepare(
          "SELECT COUNT(*) AS n FROM access_role_grant WHERE role_id = ?"
        )
        .get(role.id)
    ).toEqual({ n: 2 });
    // A grant of a permission this version does not know stays, and is not shown.
    db.prepare(
      "INSERT INTO access_role_grant (id, version, created_at, updated_at, role_id, permission) VALUES ('0190a000-0000-7000-8000-00000000ffff', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', ?, 'future.thing')"
    ).run(role.id);
    db.prepare(
      `UPDATE access_role SET limited_dimensions = '["branch","future"]' WHERE id = ?`
    ).run(role.id);
    const kept = store.roles.save({
      id: role.id,
      version: 3,
      name: "Muhasebe",
      permissions: [],
      limitedDimensions: ["technician"],
    });
    expect(kept.permissions).toEqual([]);
    expect(kept.limitedDimensions).toEqual(["technician", "future"]);
    expect(
      db
        .prepare(
          "SELECT permission FROM access_role_grant WHERE role_id = ? AND deleted_at IS NULL"
        )
        .all(role.id)
    ).toEqual([{ permission: "future.thing" }]);
    store.roles.remove(role.id, kept.version);
    expect(store.roles.get(role.id)).toBeUndefined();
    expect(store.roles.get(5 as unknown as string)).toBeUndefined();
  });

  test("should rank a ready role this program no longer brings after its own, and grant nothing by a removed role", () => {
    const { store, db, techId } = openWithUsers();
    const old = store.roles.save({
      name: "Eski",
      permissions: ["service.billing.read"],
    });
    db.prepare("UPDATE access_role SET builtin = 'legacy' WHERE id = ?").run(
      old.id
    );
    store.roles.save({ name: "Ara", permissions: [] });
    expect(store.roles.list().map((role) => role.name)).toEqual([
      "Yönetici",
      "Teknisyen",
      "Danışman",
      "Eski",
      "Ara",
    ]);
    // A sync removed the technician role while Ali still has it.
    db.prepare(
      "UPDATE access_role SET deleted_at = updated_at WHERE id = ?"
    ).run(builtinRoleId("technician"));
    expect(store.session(techId).user).toMatchObject({
      permissions: [],
      limitedDimensions: ["technician"],
    });
  });

  test("should read a hand-edited limited dimensions value as none", () => {
    const { store, db } = openStore();
    const role = store.roles.save({ name: "Depo", permissions: [] });
    db.prepare(
      `UPDATE access_role SET limited_dimensions = '[1, "branch"]' WHERE id = ?`
    ).run(role.id);
    expect(store.roles.get(role.id)?.limitedDimensions).toEqual(["branch"]);
    db.prepare(
      "UPDATE access_role SET limited_dimensions = '[]' WHERE id = ?"
    ).run(role.id);
    expect(store.roles.get(role.id)?.limitedDimensions).toEqual([]);
  });

  test("should refuse what breaks a role's rules, with the shared codes", () => {
    const { store, adminId } = openWithUsers();
    const admin = builtinRoleId("admin");
    expect(
      refusal(() =>
        store.roles.save({ id: admin, version: 1, name: "X", permissions: [] })
      )
    ).toMatchObject({ code: "CONFLICT", details: { reason: "admin_role" } });
    expect(
      refusal(() => store.roles.remove(builtinRoleId("counter"), 1))
    ).toMatchObject({ code: "CONFLICT", details: { reason: "builtin_role" } });
    const role = store.roles.save({ name: "Satış", permissions: [] });
    store.users.save({
      name: "Can",
      code: "CAN",
      roleId: role.id,
      secretKind: "pin",
      secret: "4321",
    });
    expect(refusal(() => store.roles.remove(role.id, 1))).toEqual({
      code: "CONFLICT",
      message: "Bu rolde 1 kullanıcı var. Önce onlara başka bir rol verin.",
      fields: [],
      details: { reason: "in_use" },
    });
    expect(
      refusal(() =>
        store.roles.remove("0190a000-0000-7000-8000-000000000009", 1)
      )
    ).toMatchObject({ code: "NOT_FOUND" });
    expect(
      refusal(() =>
        store.roles.save({
          id: "0190a000-0000-7000-8000-000000000009",
          name: "X",
          permissions: [],
        })
      )
    ).toMatchObject({ code: "NOT_FOUND" });
    for (const name of ["", "x".repeat(81), 3 as unknown as string])
      expect(
        refusal(() => store.roles.save({ name, permissions: [] }))
      ).toMatchObject({ code: "INVALID", fields: ["name"] });
    expect(
      refusal(() => store.roles.save({ name: "satış", permissions: [] }))
    ).toMatchObject({
      message: "Bu adla bir rol zaten var.",
      fields: ["name"],
    });
    expect(
      refusal(() => store.roles.save({ name: "Y", permissions: ["nope.read"] }))
    ).toMatchObject({
      message: "Bilinmeyen yetki: nope.read.",
      fields: ["permissions"],
    });
    expect(
      refusal(() =>
        store.roles.save({
          name: "Y",
          permissions: [],
          limitedDimensions: ["planet"],
        })
      )
    ).toMatchObject({
      message: "Bilinmeyen yetki kapsamı: planet.",
      fields: ["limitedDimensions"],
    });
    expect(() =>
      store.roles.save({
        name: "Y",
        permissions: "x" as unknown as string[],
      })
    ).toThrow(TypeError);
    expect(() =>
      store.roles.save({
        name: "Y",
        permissions: [],
        limitedDimensions: "x" as unknown as string[],
      })
    ).toThrow(TypeError);
    expect(() =>
      store.roles.save({ id: role.id, name: "Satış", permissions: [] })
    ).toThrow(TypeError);
    expect(store.roles.get(builtinRoleId("admin"))?.userCount).toBe(1);
    expect(store.users.get(adminId)?.roleName).toBe("Yönetici");
  });
});
