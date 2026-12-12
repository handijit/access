import { describe, expect, test } from "vitest";

import { DIMENSIONS, openWithUsers, recordId } from "../support/db";
import { refusal } from "../support/refusal";
import { ACCESS_UNIT_TYPE, defineScopeDimensions } from "../../lib/index";

const CHANNELS = defineScopeDimensions([
  ...DIMENSIONS.list(),
  { key: "channel", label: "Satış kanalı", valueType: ACCESS_UNIT_TYPE },
]);

describe("scope units", () => {
  test("should add, rename, make passive and list the units of a dimension access keeps", () => {
    const { store, db } = openWithUsers({ dimensions: CHANNELS });
    expect(store.units.list()).toEqual([]);
    const merkez = store.units.save({ kind: "branch", name: "  Merkez " });
    expect(merkez).toMatchObject({
      kind: "branch",
      name: "Merkez",
      status: "active",
      userCount: 0,
      version: 1,
    });
    const izmir = store.units.save({ kind: "branch", name: "İzmir" });
    const cankaya = store.units.save({ kind: "branch", name: "Çankaya" });
    // The same name in another kind is another unit.
    const online = store.units.save({ kind: "channel", name: "Merkez" });
    expect(store.units.list("branch").map((unit) => unit.name)).toEqual([
      "Çankaya",
      "İzmir",
      "Merkez",
    ]);
    const passive = store.units.save({
      id: cankaya.id,
      version: cankaya.version,
      kind: "branch",
      name: "Çankaya Şubesi",
      status: "passive",
    });
    expect(passive).toMatchObject({ status: "passive", version: 2 });
    // Active first, then Turkish order; every kind without a filter.
    expect(store.units.list().map((unit) => unit.name)).toEqual([
      "İzmir",
      "Merkez",
      "Merkez",
      "Çankaya Şubesi",
    ]);
    expect(store.units.list("channel")).toEqual([
      expect.objectContaining({ id: online.id }),
    ]);
    expect(store.units.get(izmir.id)?.name).toBe("İzmir");
    expect(store.units.get(recordId(9))).toBeUndefined();
    expect(store.units.get(5 as unknown as string)).toBeUndefined();
    expect(
      db
        .prepare(
          "SELECT COUNT(*) AS n FROM data_journal WHERE table_name = 'access_unit'"
        )
        .get()
    ).toEqual({ n: 5 });
  });

  test("should refuse a kind that is not access's, a changed kind, a bad or taken name", () => {
    const { store } = openWithUsers({ dimensions: CHANNELS });
    const merkez = store.units.save({ kind: "branch", name: "Merkez" });
    expect(
      refusal(() => store.units.save({ kind: "warehouse", name: "Ana depo" }))
    ).toMatchObject({
      code: "INVALID",
      message: "Bilinmeyen birim türü: warehouse.",
      fields: ["kind"],
    });
    expect(
      refusal(() =>
        store.units.save({ kind: 7 as unknown as string, name: "X" })
      )
    ).toMatchObject({ message: "Bilinmeyen birim türü: 7.", fields: ["kind"] });
    expect(
      refusal(() =>
        store.units.save({
          id: merkez.id,
          version: 1,
          kind: "channel",
          name: "Merkez",
        })
      )
    ).toMatchObject({ code: "INVALID", fields: ["kind"] });
    for (const name of ["  ", "x".repeat(81), 5 as unknown as string])
      expect(
        refusal(() => store.units.save({ kind: "branch", name }))
      ).toMatchObject({ fields: ["name"] });
    expect(
      refusal(() => store.units.save({ kind: "branch", name: "MERKEZ" }))
    ).toMatchObject({
      code: "INVALID",
      message: 'Bu adla bir şube zaten var: "Merkez".',
      fields: ["name"],
    });
    expect(
      refusal(() =>
        store.units.save({ id: recordId(9), kind: "branch", name: "Yeni" })
      )
    ).toMatchObject({ code: "NOT_FOUND" });
    expect(() =>
      store.units.save({
        kind: "branch",
        name: "Yeni",
        status: "closed" as "active",
      })
    ).toThrow(TypeError);
    expect(() =>
      store.units.save({ id: merkez.id, kind: "branch", name: "Merkez 2" })
    ).toThrow(TypeError);
    expect(
      store.units.save({
        id: merkez.id,
        version: 1,
        kind: "branch",
        name: "merkez",
      }).name
    ).toBe("merkez");
  });

  test("should name only live units of the kind in a scope and keep a unit in a scope", () => {
    const { store, techId, adminId } = openWithUsers({
      dimensions: CHANNELS,
    });
    const merkez = store.units.save({ kind: "branch", name: "Merkez" });
    const online = store.units.save({ kind: "channel", name: "İnternet" });
    expect(
      refusal(() =>
        store.users.setScopes(techId, [
          { dimension: "branch", valueId: online.id },
        ])
      )
    ).toMatchObject({
      code: "INVALID",
      message:
        "Seçilen şube bulunamadı; silinmiş olabilir. Listeyi yenileyip yeniden seçin.",
      fields: ["scopes"],
    });
    store.users.setScopes(techId, [
      { dimension: "branch", valueId: merkez.id },
      { dimension: "channel", valueId: online.id },
      // A warehouse is another package's record: access does not look it up.
      { dimension: "warehouse", valueId: recordId(1) },
    ]);
    store.users.setScopes(adminId, [
      { dimension: "branch", valueId: merkez.id },
    ]);
    expect(store.units.get(merkez.id)?.userCount).toBe(2);
    expect(refusal(() => store.units.remove(merkez.id, 1))).toEqual({
      code: "CONFLICT",
      message:
        "Bu birim 2 kullanıcının yetki kapsamında. Önce onların kapsamından çıkarın ya da birimi pasif yapın.",
      fields: [],
      details: { reason: "in_use" },
    });
    const passive = store.units.save({
      id: merkez.id,
      version: 1,
      kind: "branch",
      name: "Merkez",
      status: "passive",
    });
    expect(store.session(techId).user?.scopes.branch).toEqual([merkez.id]);
    store.users.setScopes(techId, []);
    store.users.setScopes(adminId, []);
    store.units.remove(merkez.id, passive.version);
    expect(store.units.get(merkez.id)).toBeUndefined();
    expect(refusal(() => store.units.remove(merkez.id, 3))).toMatchObject({
      code: "NOT_FOUND",
    });
    expect(store.units.save({ kind: "branch", name: "Merkez" }).id).not.toBe(
      merkez.id
    );
  });
});
