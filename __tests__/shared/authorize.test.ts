import { describe, expect, test } from "vitest";

import {
  ACCESS_PERMISSIONS,
  ACCESS_UNIT_TYPE,
  authorize,
  authorizeRecord,
  authorizeScope,
  defineScopeDimensions,
  mergeScopeDimensions,
  open,
  outOfScope,
  read,
  recordInScope,
  scopeAllows,
  scopeFilter,
  scopeValues,
  toScopes,
  toSessionScopes,
  write,
} from "../../lib/index";

const ON = { enabled: true, locked: false };

describe("the verdict", () => {
  test("should let everything through with users off, an open or an undecided channel", () => {
    const off = { enabled: false, locked: false, permissions: null };
    expect(authorize(write("x.y"), off)).toEqual({ ok: true });
    expect(authorize(null, { ...ON, permissions: null })).toEqual({ ok: true });
    expect(authorize(open, { ...ON, permissions: null })).toEqual({ ok: true });
  });

  test("should refuse as FORBIDDEN with the reason and the labels", () => {
    expect(authorize(read(), { ...ON, permissions: null })).toEqual({
      ok: false,
      code: "FORBIDDEN",
      reason: "signed_out",
      message:
        "Oturum kapalı. Devam etmek için kullanıcınızı seçip PIN ya da parolanızı girin.",
      missing: [],
    });
    expect(
      authorize(read(), { enabled: true, locked: true, permissions: new Set() })
    ).toMatchObject({ code: "FORBIDDEN", reason: "locked" });
    const held = { ...ON, permissions: new Set(["access.audit.read"]) };
    expect(authorize(read("access.audit.read"), held)).toEqual({ ok: true });
    expect(
      authorize(
        write("access.users.write", "access.period-lock.write", "x.write"),
        held,
        { permissions: ACCESS_PERMISSIONS }
      )
    ).toEqual({
      ok: false,
      code: "FORBIDDEN",
      reason: "missing_permission",
      message:
        "Bu işlem için yetkiniz yok (Kullanıcı ve rol yönetimi, Dönem kilidi koyma ve kaldırma, x.write). Rolünüze bu yetkiyi yönetici ekleyebilir.",
      missing: ["access.users.write", "access.period-lock.write", "x.write"],
    });
    expect(
      authorize(write("x.write"), held, {
        texts: { verdict: { forbidden: "Yok: {permissions}" } },
      })
    ).toMatchObject({ message: "Yok: x.write" });
  });
});

const DIMENSIONS = defineScopeDimensions([
  { key: "branch", label: "Şube", valueType: ACCESS_UNIT_TYPE },
  { key: "technician", label: "Teknisyen", valueType: "employee.employee" },
]);

describe("scopes", () => {
  test("should declare and merge dimensions", () => {
    const more = mergeScopeDimensions(
      DIMENSIONS,
      defineScopeDimensions([
        { key: "rack", label: "Raf", valueType: "paket_lastik.rack" },
      ])
    );
    expect(more.keys).toEqual(["branch", "technician", "rack"]);
    expect(more.has("rack")).toBe(true);
    expect(more.get("rack").valueType).toBe("paket_lastik.rack");
    expect(() => more.get("x")).toThrow(TypeError);
    expect(more.label("branch")).toBe("Şube");
    expect(more.label("x")).toBe("x");
    expect(more.list()).toHaveLength(3);
    expect(() => mergeScopeDimensions(DIMENSIONS, DIMENSIONS)).toThrow(
      "declared twice"
    );
    expect(() => defineScopeDimensions({} as never)).toThrow(TypeError);
    for (const spec of [
      null,
      { key: "Branch", label: "x", valueType: "a.b" },
      { key: "b", label: "", valueType: "a.b" },
      { key: "b", label: "x", valueType: "a_b.c" },
      { key: "b", label: "x", valueType: 3 },
    ])
      expect(() => defineScopeDimensions([spec as never])).toThrow(TypeError);
  });

  test("should limit a user to the records of each dimension with values", () => {
    expect(toScopes(null)).toBeNull();
    const scopes = toScopes({ branch: ["b1", "b2"], technician: [] });
    expect(scopes).toEqual(new Map([["branch", new Set(["b1", "b2"])]]));
    expect(scopeAllows(scopes, "branch", "b1")).toBe(true);
    expect(scopeAllows(scopes, "branch", "b3")).toBe(false);
    expect(scopeAllows(scopes, "technician", "t1")).toBe(true);
    expect(scopeAllows(null, "branch", "b3")).toBe(true);
    expect(scopeValues(scopes, "branch")).toEqual(["b1", "b2"]);
    expect(scopeValues(scopes, "technician")).toBeNull();
    expect(scopeValues(null, "branch")).toBeNull();
    expect(toSessionScopes(null, ["technician"])).toBeNull();
    expect(toSessionScopes({ branch: ["b1"] })).toEqual(
      new Map([["branch", new Set(["b1"])]])
    );
    expect(
      toSessionScopes({ branch: ["b1"] }, ["technician", "branch"])
    ).toEqual(
      new Map([
        ["branch", new Set(["b1"])],
        ["technician", new Set()],
      ])
    );
  });

  test("should check a record in every dimension it is classified by", () => {
    const scopes = toSessionScopes({ branch: ["b1"], technician: ["t1"] }, []);
    expect(outOfScope(null, { branch: "b9" })).toBeNull();
    expect(outOfScope(scopes, { other: "x" })).toBeNull();
    expect(
      outOfScope(scopes, { branch: "b1", technician: ["t2", "t1"] })
    ).toBeNull();
    expect(outOfScope(scopes, { branch: null })).toBe("branch");
    expect(outOfScope(scopes, { branch: "b1", technician: undefined })).toBe(
      "technician"
    );
    expect(recordInScope(scopes, { branch: "b1" })).toBe(true);
    expect(recordInScope(scopes, { branch: "b2" })).toBe(false);
    expect(authorizeScope(scopes, "branch", "b1")).toEqual({ ok: true });
    expect(
      authorizeScope(scopes, "branch", "b2", { dimensions: DIMENSIONS })
    ).toEqual({
      ok: false,
      code: "FORBIDDEN",
      reason: "out_of_scope",
      message:
        "Bu kayıt yetki kapsamınızın dışında (Şube). Kapsamınızı yönetici genişletebilir.",
      missing: [],
    });
    expect(authorizeScope(scopes, "branch", "b2").ok || "").toBe("");
    expect(authorizeRecord(scopes, { branch: "b1" })).toEqual({ ok: true });
    expect(
      authorizeRecord(scopes, { technician: "t2" }, { dimensions: DIMENSIONS })
    ).toMatchObject({
      reason: "out_of_scope",
      message: expect.stringContaining("(Teknisyen)"),
    });
  });

  test("should give a list's condition for the limited dimensions only", () => {
    const scopes = toSessionScopes({ branch: ["b1", "b2"] }, ["technician"]);
    expect(
      scopeFilter(scopes, {
        branch: "w.branch_unit_id",
        technician: "technician_id",
        other: "x",
      })
    ).toEqual({
      where: "(w.branch_unit_id IN (?, ?)) AND (0)",
      params: ["b1", "b2"],
    });
    expect(scopeFilter(null, { branch: "branch_unit_id" })).toBeNull();
    expect(scopeFilter(scopes, {})).toBeNull();
    expect(() => scopeFilter(scopes, { branch: "1; DROP" })).toThrow(TypeError);
  });
});
