import { describe, expectTypeOf, test } from "vitest";

import { defineChannelRules, definePermissions, read } from "../lib/index";
import type {
  AccessClient,
  AccessErrorCode,
  CredentialRefusal,
  CredentialRefusalCode,
  SessionInfo,
  Verdict,
} from "../lib/index";
import type { AccessStore } from "../lib/sqlite";

describe("type surface", () => {
  test("should type the refusals in the shared codes", () => {
    expectTypeOf<AccessErrorCode>().toEqualTypeOf<
      "INVALID" | "NOT_FOUND" | "CONFLICT" | "PERIOD_LOCKED"
    >();
    expectTypeOf<CredentialRefusalCode>().toEqualTypeOf<
      | "NOT_FOUND"
      | "WRONG_STATUS"
      | "INVALID"
      | "BLOCKED"
      | "FORBIDDEN"
      | "CONFLICT"
    >();
    expectTypeOf<
      Extract<Verdict, { ok: false }>["code"]
    >().toEqualTypeOf<"FORBIDDEN">();
    expectTypeOf<CredentialRefusal["reason"]>().toExtend<string | null>();
  });

  test("should type the channel rules over the contract's channels", () => {
    const registry = definePermissions([{ key: "a.read", label: "A" }]);
    const rules = defineChannelRules<"a:list" | "a:get">(registry, {
      "a:list": read("a.read"),
      "a:get": read("a.read"),
    });
    expectTypeOf(rules.channels).toEqualTypeOf<
      readonly ("a:list" | "a:get")[]
    >();
    // @ts-expect-error a channel without a rule does not compile
    defineChannelRules<"a:list" | "a:get">(registry, { "a:list": read() });
  });

  test("should give the client the store's answers, made async", () => {
    expectTypeOf<AccessClient["users"]["list"]>().returns.toEqualTypeOf<
      Promise<ReturnType<AccessStore["users"]["list"]>>
    >();
    expectTypeOf<
      ReturnType<AccessStore["session"]>
    >().toEqualTypeOf<SessionInfo>();
  });
});
