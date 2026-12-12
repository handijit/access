import { describe, expect, test } from "vitest";

import {
  ACCESS_PERMISSIONS,
  canUse,
  createAccessSession,
  createConfirmations,
  defineScopeDimensions,
  read,
  write,
} from "../../lib/index";
import type {
  CredentialResult,
  SessionCalls,
  SessionInfo,
  SessionUser,
  Verification,
} from "../../lib/index";

const DIMENSIONS = defineScopeDimensions([
  { key: "branch", label: "Şube", valueType: "access.unit" },
  { key: "technician", label: "Teknisyen", valueType: "employee.employee" },
]);

const user = (overrides: Partial<SessionUser> = {}): SessionUser => ({
  id: "u1",
  name: "Ali",
  code: "ALI",
  roleName: "Teknisyen",
  secretKind: "pin",
  hasSecret: true,
  roleId: "r1",
  isAdmin: false,
  permissions: ["access.audit.read"],
  scopes: { branch: ["b1"] },
  limitedDimensions: ["technician"],
  hasRecoveryKey: false,
  ...overrides,
});

/** A store in memory: who is active, whose secret is "1234", the opening password "acilis". */
const fakeStore = () => {
  const state = {
    enabled: true,
    opening: false,
    current: user(),
    failLoad: false,
  };
  const info = (userId: string | null): SessionInfo => ({
    enabled: state.enabled,
    tiles: state.enabled ? [state.current] : [],
    user: state.enabled && userId === state.current.id ? state.current : null,
    hasRecoveryKey: false,
    opening: state.opening,
  });
  const refuse = {
    ok: false as const,
    code: "INVALID" as const,
    reason: "wrong_secret" as const,
    message: "Yanlış.",
    retryAfterSeconds: null,
    attemptsLeft: 4,
  };
  const calls: SessionCalls = {
    verify: async ({ code, secret }): Promise<Verification> =>
      code === state.current.code && secret === "1234"
        ? { ok: true, user: state.current }
        : refuse,
    load: async (userId) => {
      if (state.failLoad) throw new Error("disk");
      return info(userId);
    },
    open: ({ password }): CredentialResult =>
      password === "acilis" ? { ok: true, message: "Açıldı." } : refuse,
  };
  return { state, calls };
};

describe("the session", () => {
  test("should refuse everything until the first read, then follow it", async () => {
    const { state, calls } = fakeStore();
    const session = createAccessSession({
      calls,
      permissions: ACCESS_PERMISSIONS,
      dimensions: DIMENSIONS,
    });
    expect(session.status()).toMatchObject({
      loaded: false,
      enabled: true,
      user: null,
      openingLocked: false,
    });
    expect(session.check(read())).toMatchObject({ reason: "signed_out" });
    expect(session.can("access.audit.read")).toBe(false);
    expect(session.scopes()).toEqual(
      new Map([
        ["branch", new Set()],
        ["technician", new Set()],
      ])
    );
    state.failLoad = true;
    await expect(session.refresh()).rejects.toThrow("disk");
    expect(session.status().loaded).toBe(false);
    state.failLoad = false;
    expect((await session.refresh()).loaded).toBe(true);
    expect(session.actorId()).toBeNull();
    expect(session.permissions()).toEqual(new Set());
  });

  test("should reach no dimension it was given while nobody is signed in", async () => {
    const { calls } = fakeStore();
    const session = createAccessSession({ calls });
    await session.refresh();
    expect(session.scopes()).toEqual(new Map());
  });

  test("should open everything while users are off", async () => {
    const { state, calls } = fakeStore();
    state.enabled = false;
    const session = createAccessSession({ calls });
    await session.refresh();
    expect(session.status()).toMatchObject({ enabled: false, tiles: [] });
    expect(session.check(write("x.write"))).toEqual({ ok: true });
    expect(session.can("x.write")).toBe(true);
    expect(session.permissions()).toBeNull();
    expect(session.scopes()).toBeNull();
    expect(session.checkScope("branch", "b9")).toEqual({ ok: true });
    expect(session.checkRecord({ branch: "b9" })).toEqual({ ok: true });
    expect(session.checkIdle()).toBe(false);
  });

  test("should sign in, check permissions and scopes, lock, unlock and sign out", async () => {
    const { calls } = fakeStore();
    const confirmations = createConfirmations();
    const session = createAccessSession({
      calls,
      permissions: ACCESS_PERMISSIONS,
      dimensions: DIMENSIONS,
      confirmations,
      texts: { signIn: { signedOut: "Giriş yapın." } },
    });
    await session.refresh();
    expect(await session.unlock("1234")).toEqual({
      ok: false,
      code: "FORBIDDEN",
      reason: "signed_out",
      message: "Giriş yapın.",
      retryAfterSeconds: null,
      attemptsLeft: null,
    });
    expect(await session.signIn({ code: "ALI", secret: "0000" })).toMatchObject(
      { ok: false, reason: "wrong_secret" }
    );
    confirmations.grant("records.delete");
    const signed = await session.signIn({ code: "ALI", secret: "1234" });
    expect(signed).toMatchObject({ ok: true, status: { user: { id: "u1" } } });
    expect(confirmations.holds("records.delete")).toBe(false);
    expect(session.actorId()).toBe("u1");
    expect(session.check(read("access.audit.read"))).toEqual({ ok: true });
    expect(session.check(write("access.users.write"))).toMatchObject({
      reason: "missing_permission",
      message: expect.stringContaining("Kullanıcı ve rol yönetimi"),
    });
    expect(session.can("access.audit.read")).toBe(true);
    expect(session.can("access.users.write")).toBe(false);
    expect(session.permissions()).toEqual(new Set(["access.audit.read"]));
    expect(session.scopes()).toEqual(
      new Map([
        ["branch", new Set(["b1"])],
        ["technician", new Set()],
      ])
    );
    expect(session.checkScope("branch", "b1")).toEqual({ ok: true });
    expect(session.checkScope("branch", "b2")).toMatchObject({
      reason: "out_of_scope",
      message: expect.stringContaining("(Şube)"),
    });
    expect(session.checkRecord({ technician: "t1" })).toMatchObject({
      reason: "out_of_scope",
    });
    confirmations.grant("records.delete");
    expect(session.lock()).toMatchObject({ locked: true });
    expect(confirmations.holds("records.delete")).toBe(false);
    expect(session.check(read())).toMatchObject({ reason: "locked" });
    expect(session.checkScope("branch", "b1")).toMatchObject({
      reason: "locked",
    });
    expect(session.can("access.audit.read")).toBe(false);
    expect((await session.unlock("1234")).ok).toBe(true);
    expect(session.status().locked).toBe(false);
    expect(session.signOut()).toMatchObject({ user: null, locked: false });
    expect(session.lock()).toMatchObject({ locked: false });
    expect(session.checkRecord({ branch: "b1" })).toMatchObject({
      reason: "signed_out",
    });
  });

  test("should drop a user gone stale on a refresh", async () => {
    const { state, calls } = fakeStore();
    const session = createAccessSession({ calls });
    await session.refresh();
    await session.signIn({ code: "ALI", secret: "1234" });
    // A restored backup gave the id to someone with another code.
    state.current = user({ code: "VELI" });
    expect((await session.refresh()).user).toBeNull();
    expect(session.actorId()).toBeNull();
  });

  test("should keep a locked session as it was when the new user's read fails", async () => {
    const { state, calls } = fakeStore();
    const session = createAccessSession({ calls });
    await session.refresh();
    await session.signIn({ code: "ALI", secret: "1234" });
    session.lock();
    state.failLoad = true;
    await expect(
      session.signIn({ code: "ALI", secret: "1234" })
    ).rejects.toThrow("disk");
    expect(session.status().locked).toBe(true);
  });

  test("should lock itself after the idle minutes", async () => {
    const { calls } = fakeStore();
    let now = 1_000_000;
    const confirmations = createConfirmations({ now: () => now });
    const session = createAccessSession({
      calls,
      idleMinutes: 2,
      now: () => now,
      confirmations,
    });
    expect(session.status().idleMinutes).toBe(2);
    await session.refresh();
    expect(session.checkIdle()).toBe(false);
    await session.signIn({ code: "ALI", secret: "1234" });
    now += 60_000;
    expect(session.checkIdle()).toBe(false);
    session.touch();
    now += 119_000;
    expect(session.checkIdle()).toBe(false);
    // A clock set back starts a new idle period.
    now -= 500_000;
    expect(session.checkIdle()).toBe(false);
    now += 120_000;
    confirmations.grant("a.b");
    expect(session.checkIdle()).toBe(true);
    expect(confirmations.holds("a.b")).toBe(false);
    expect(session.checkIdle()).toBe(false);
    session.setIdleMinutes(0);
    expect(session.status().idleMinutes).toBe(0);
    session.setIdleMinutes(-3);
    expect(session.status().idleMinutes).toBe(0);
    await session.unlock("1234");
    now += 10_000_000;
    expect(session.checkIdle()).toBe(false);
    expect(
      createAccessSession({ calls, idleMinutes: 1.5 }).status().idleMinutes
    ).toBe(0);
  });

  test("should keep everything closed behind the opening password", async () => {
    const { state, calls } = fakeStore();
    state.opening = true;
    const session = createAccessSession({
      calls,
      dimensions: DIMENSIONS,
    });
    await session.refresh();
    await session.signIn({ code: "ALI", secret: "1234" });
    expect(session.status().openingLocked).toBe(true);
    expect(session.check(read())).toMatchObject({
      reason: "locked",
      message:
        "Program açılış parolasıyla korunuyor. Devam etmek için açılış parolasını girin.",
    });
    expect(session.checkScope("branch", "b1")).toMatchObject({
      message: expect.stringContaining("açılış parolası"),
    });
    expect(session.check(null)).toEqual({ ok: true });
    expect(session.permissions()).toEqual(new Set());
    expect(session.scopes()?.get("branch")).toEqual(new Set());
    expect(session.actorId()).toBeNull();
    expect(session.can("access.audit.read")).toBe(false);
    expect(session.view()).toEqual({
      enabled: true,
      locked: true,
      permissions: new Set(),
    });
    expect(await session.openProgram("yanlis")).toMatchObject({ ok: false });
    expect(await session.openProgram("acilis")).toMatchObject({
      ok: true,
      status: { openingLocked: false },
    });
    expect(session.actorId()).toBe("u1");
    const without = createAccessSession({
      calls: { verify: calls.verify, load: calls.load },
    });
    await expect(without.openProgram("acilis")).rejects.toThrow(TypeError);
  });

  test("should refuse calls or confirmations it cannot use", () => {
    const { calls } = fakeStore();
    for (const bad of [null, {}, { verify: calls.verify }])
      expect(() => createAccessSession({ calls: bad as never })).toThrow(
        TypeError
      );
    for (const confirmations of [null, 3, {}])
      expect(() =>
        createAccessSession({ calls, confirmations: confirmations as never })
      ).toThrow(TypeError);
  });

  test("should tell a page what the status lets it use", () => {
    const status = {
      loaded: true,
      enabled: true,
      locked: false,
      user: user(),
      tiles: [],
      idleMinutes: 0,
      needsRecoveryKey: false,
      canRecover: false,
      openingLocked: false,
    };
    expect(canUse(status, "access.audit.read")).toBe(true);
    expect(canUse(status, "x.write")).toBe(false);
    expect(canUse({ ...status, locked: true }, "access.audit.read")).toBe(
      false
    );
    expect(canUse({ ...status, user: null }, "access.audit.read")).toBe(false);
    expect(canUse({ ...status, loaded: false }, "access.audit.read")).toBe(
      false
    );
    expect(canUse({ ...status, openingLocked: true }, "x.write")).toBe(false);
    expect(canUse({ ...status, enabled: false, user: null }, "x.write")).toBe(
      true
    );
  });

  test("should ask an administrator without a key on this computer to make one", async () => {
    const { state, calls } = fakeStore();
    state.current = user({ isAdmin: true });
    const session = createAccessSession({ calls });
    await session.refresh();
    await session.signIn({ code: "ALI", secret: "1234" });
    expect(session.status()).toMatchObject({
      needsRecoveryKey: true,
      canRecover: false,
    });
  });
});
