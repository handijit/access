import { describe, expect, test } from "vitest";

import {
  ACCESS_PERMISSIONS,
  assertChannelCoverage,
  AUDIT_PERMISSION,
  defineChannelRules,
  definePermissions,
  isPermissionKey,
  mergePermissions,
  open,
  PERIOD_LOCK_PERMISSION,
  read,
  USERS_PERMISSION,
  write,
} from "../../lib/index";

const SERVICE = definePermissions([
  { key: "service.workorder.read", label: "İş emri görme", group: "Servis" },
  { key: "service.workorder.write", label: "İş emri yazma", group: "Servis" },
  { key: "workorder.reopen", label: "İş emrini yeniden açma" },
]);

describe("permissions", () => {
  test("should keep the package's own keys in ORTAK §10's form", () => {
    expect(ACCESS_PERMISSIONS.keys).toEqual([
      "access.users.write",
      "access.audit.read",
      "access.period-lock.write",
    ]);
    expect([
      USERS_PERMISSION,
      AUDIT_PERMISSION,
      PERIOD_LOCK_PERMISSION,
    ]).toEqual(ACCESS_PERMISSIONS.keys);
    expect(ACCESS_PERMISSIONS.groups()).toEqual([
      {
        group: "Yönetim",
        permissions: [...ACCESS_PERMISSIONS.keys],
      },
    ]);
  });

  test("should read, order and merge a registry", () => {
    const all = mergePermissions(ACCESS_PERMISSIONS, SERVICE);
    expect(all.has("workorder.reopen")).toBe(true);
    expect(all.has("nope")).toBe(false);
    expect(all.get("service.workorder.read")).toEqual({
      key: "service.workorder.read",
      label: "İş emri görme",
      group: "Servis",
    });
    expect(all.get("workorder.reopen")).toEqual({
      key: "workorder.reopen",
      label: "İş emrini yeniden açma",
    });
    expect(() => all.get("nope")).toThrow(TypeError);
    expect(all.label("access.audit.read")).toBe("Denetim kaydını görme");
    expect(all.label("nope")).toBe("nope");
    expect(all.list()).toHaveLength(6);
    expect(all.groups().map((group) => group.group)).toEqual([
      "Yönetim",
      "Servis",
      "",
    ]);
    expect(
      all.order([
        "workorder.reopen",
        "nope",
        "access.users.write",
        "workorder.reopen",
      ])
    ).toEqual(["access.users.write", "workorder.reopen"]);
    expect(() => mergePermissions(SERVICE, SERVICE)).toThrow("declared twice");
  });

  test("should refuse a registry a program could not trust", () => {
    expect(() => definePermissions("x" as never)).toThrow(TypeError);
    for (const spec of [
      null,
      { key: "Bad", label: "x" },
      { key: "a".repeat(121), label: "x" },
      { key: "a.b", label: " " },
      { key: "a.b", label: "x", group: 3 },
    ])
      expect(() => definePermissions([spec as never])).toThrow(TypeError);
    expect(isPermissionKey("service.workorder.write")).toBe(true);
    expect(isPermissionKey("a-b.c")).toBe(true);
    for (const value of ["", "A", "a..b", "a_b", 4, null])
      expect(isPermissionKey(value)).toBe(false);
  });
});

describe("channel rules", () => {
  const registry = mergePermissions(ACCESS_PERMISSIONS, SERVICE);

  test("should decide every channel's requirement in one place", () => {
    const rules = defineChannelRules<
      "session:status" | "workorder:list" | "workorder:save" | "workorder:do",
      { kind: string }
    >(registry, {
      "session:status": open,
      "workorder:list": read("service.workorder.read"),
      "workorder:save": write("service.workorder.write"),
      "workorder:do": (input, facts) =>
        facts.kind === "reopen"
          ? write("workorder.reopen")
          : input === "bad"
            ? write("nope")
            : read(),
    });
    expect(rules.channels).toEqual([
      "session:status",
      "workorder:list",
      "workorder:save",
      "workorder:do",
    ]);
    expect(rules.has("workorder:list")).toBe(true);
    expect(rules.has("other")).toBe(false);
    expect(rules.requirementFor("other")).toBeNull();
    expect(rules.requirementFor("workorder:list")).toEqual({
      access: "read",
      permissions: ["service.workorder.read"],
    });
    expect(
      rules.requirementFor("workorder:do", {}, { kind: "reopen" })
    ).toEqual({ access: "write", permissions: ["workorder.reopen"] });
    expect(rules.requirementFor("workorder:do")).toEqual({
      access: "read",
      permissions: [],
    });
    expect(() => rules.requirementFor("workorder:do", "bad")).toThrow(
      "does not declare"
    );
    expect(
      rules.coverage(
        [
          "session:status",
          "workorder:list",
          "workorder:save",
          "updater:check",
          "new:one",
        ],
        { ignore: [/^updater:/, "workorder:do"] }
      )
    ).toEqual({ complete: false, unclassified: ["new:one"], unknown: [] });
    expect(rules.coverage(["session:status"]).unknown).toEqual([
      "workorder:list",
      "workorder:save",
      "workorder:do",
    ]);
    expect(() =>
      assertChannelCoverage(rules, ["session:status", "x:y"], {
        ignore: ["workorder:list", "workorder:save", "workorder:do"],
      })
    ).toThrow("channels without a rule: x:y");
    expect(() => assertChannelCoverage(rules, ["session:status"])).toThrow(
      "rules for channels the contract lacks: workorder:list, workorder:save, workorder:do"
    );
    expect(() =>
      assertChannelCoverage(rules, [
        "session:status",
        "workorder:list",
        "workorder:save",
        "workorder:do",
      ])
    ).not.toThrow();
  });

  test("should refuse a rule that is no requirement or names no declared permission", () => {
    expect(() => defineChannelRules(registry, null as never)).toThrow(
      TypeError
    );
    for (const rule of [
      null,
      { access: "delete", permissions: [] },
      { access: "read", permissions: "x" },
      write("nope.write"),
      { access: "open", permissions: ["workorder.reopen"] },
    ])
      expect(() => defineChannelRules(registry, { a: rule as never })).toThrow(
        TypeError
      );
  });
});
