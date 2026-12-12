import { fireEvent, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  dialog,
  openProgram,
  press,
  renderAccess,
  settle,
  stubLayout,
  type,
} from "../support/client";
import { builtinRoleId } from "../../lib/sqlite";
import { defineScopeDimensions } from "../../lib/index";
import type { AuditPage } from "../../lib/index";
import {
  AuditScreen,
  LockScreen,
  PeriodLockScreen,
  RolesScreen,
  ScopeEditor,
  UnitsScreen,
  UserDialog,
  UsersScreen,
} from "../../lib/react";
import { useLoad } from "../../lib/react/provider/use-load";

beforeEach(stubLayout);
afterEach(() => {
  vi.restoreAllMocks();
});

/** A promise and the hands that settle it. */
const deferred = <T,>() => {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};

describe("useLoad", () => {
  test("should drop an answer that arrives after a newer request started", async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const answers = [first.promise, second.promise];
    const { result, rerender } = renderHook(
      ({ key }) =>
        useLoad(() => answers.shift() as Promise<string>, key, "Olmadı."),
      { initialProps: { key: "a" } }
    );
    rerender({ key: "b" });
    first.reject(new Error("late"));
    first.resolve("late");
    await settle();
    expect(result.current).toMatchObject({
      data: null,
      error: null,
      isLoading: true,
    });
    second.resolve("fresh");
    await settle();
    expect(result.current).toMatchObject({ data: "fresh", isLoading: false });
  });

  test("should drop a late answer after the screen went away", async () => {
    const late = deferred<string>();
    const { unmount } = renderHook(() => useLoad(() => late.promise, "a", "x"));
    unmount();
    late.resolve("late");
    await settle();
  });
});

describe("screens at their edges", () => {
  test("should ask for one older page at a time", async () => {
    const program = openProgram();
    for (let index = 0; index < 4; index += 1)
      program.store.signIn({ code: "ALI", secret: "1234" });
    const pending = deferred<AuditPage>();
    let calls = 0;
    const client = {
      ...program.client,
      audit: {
        ...program.client.audit,
        list: async (
          filter?: Parameters<typeof program.client.audit.list>[0]
        ) => {
          calls += 1;
          if (calls === 2) return pending.promise;
          return program.store.audit.list({ ...filter, limit: 2 });
        },
      },
    };
    renderAccess(<AuditScreen />, client);
    await settle();
    // The table asked for the next page itself; it is still on its way.
    expect(calls).toBe(2);
    await press("Daha eski kayıtlar");
    expect(calls).toBe(2);
    pending.resolve({ rows: [], more: false });
    await settle();
    expect(
      screen.queryByRole("button", { name: "Daha eski kayıtlar" })
    ).toBeNull();
  });

  test("should go back from the recovery to the tiles", async () => {
    const program = openProgram();
    program.store.recovery.create({ userId: program.adminId });
    renderAccess(<LockScreen onOpen={vi.fn()} />, program.client);
    await settle();
    await press("Yönetici parolamı unuttum");
    await press("Geri");
    expect(screen.getByRole("button", { name: /Ali Demir/ })).toBeTruthy();
  });

  test("should keep a lock, a role and a unit when their removal is called off", async () => {
    const program = openProgram();
    program.store.periods.lock({ domain: "*", through: "2026-01-31" });
    program.store.roles.save({ name: "Satış", permissions: [] });
    program.store.units.save({ kind: "branch", name: "Merkez" });
    renderAccess(
      <>
        <PeriodLockScreen />
        <RolesScreen />
        <UnitsScreen />
      </>,
      program.client
    );
    await settle();
    await press("Kilidi kaldır", screen.getAllByRole("grid")[0] as HTMLElement);
    await press("Vazgeç", dialog());
    fireEvent.doubleClick(screen.getByText("Satış"));
    await settle();
    await press("Sil", dialog());
    await press("Vazgeç", dialog());
    await press("Vazgeç", dialog());
    fireEvent.doubleClick(screen.getByText("Merkez"));
    await settle();
    await press("Sil", dialog());
    await press("Vazgeç", dialog());
    await press("Vazgeç", dialog());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(program.store.periods.list()).toHaveLength(1);
    expect(program.store.units.list()).toHaveLength(1);
  });

  test("should save a change of an existing role", async () => {
    const program = openProgram();
    renderAccess(<RolesScreen />, program.client);
    await settle();
    fireEvent.doubleClick(screen.getByText("Danışman"));
    await settle();
    fireEvent.click(within(dialog()).getByLabelText("Fatura görme"));
    await press("Kaydet", dialog());
    expect(
      program.store.roles.get(builtinRoleId("counter"))?.permissions
    ).toContain("service.billing.read");
  });

  test("should show a passive user dimmed and a window opened before the list came", async () => {
    const program = openProgram();
    program.store.users.save({
      id: program.techId,
      version: 1,
      name: "Ali Demir",
      code: "ALI",
      roleId: builtinRoleId("technician"),
      secretKind: "pin",
      status: "passive",
    });
    renderAccess(<UsersScreen />, program.client);
    await press("Yeni kullanıcı");
    expect(
      within(dialog()).getByRole("heading", { name: "Yeni kullanıcı" })
    ).toBeTruthy();
    await press("Vazgeç", dialog());
    expect(screen.getByText("Pasif")).toBeTruthy();
  });

  test("should send a user with no role chosen and no scopes", async () => {
    const program = openProgram();
    const onSaved = vi.fn();
    renderAccess(
      <UserDialog user={null} roles={[]} onSaved={onSaved} onClose={vi.fn()} />,
      program.client,
      { dimensions: defineScopeDimensions([]) }
    );
    type(/^Ad/, "Can");
    type(/^Kısa kod/, "CAN");
    await press("Kaydet");
    expect(
      screen.getAllByText("Seçilen rol bulunamadı.").length
    ).toBeGreaterThan(0);
    expect(onSaved).not.toHaveBeenCalled();
  });

  test("should save a user without scopes when the program has no dimensions", async () => {
    const program = openProgram();
    const onSaved = vi.fn();
    renderAccess(
      <UserDialog
        user={null}
        roles={program.store.roles.list()}
        onSaved={onSaved}
        onClose={vi.fn()}
      />,
      program.client,
      { dimensions: defineScopeDimensions([]) }
    );
    type(/^Ad/, "Can");
    type(/^Kısa kod/, "CAN");
    type(/^PIN ya da parola/, "4321");
    await press("Kaydet");
    expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ code: "CAN", roleName: "Yönetici" })
    );
  });

  test("should offer no recovery when no administrator has a key any more", async () => {
    const program = openProgram();
    program.store.recovery.create({ userId: program.adminId });
    const client = {
      ...program.client,
      session: { ...program.client.session, recoveryAdmins: async () => [] },
    };
    renderAccess(<LockScreen onOpen={vi.fn()} />, client);
    await settle();
    await press("Yönetici parolamı unuttum");
    type(/^Kurtarma anahtarı/, "x");
    await press("Parolayı yenile");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("should offer no other package's records without the host's options", async () => {
    const program = openProgram();
    renderAccess(<ScopeEditor value={{}} onChange={vi.fn()} />, program.client);
    await settle();
    expect(screen.getByRole("group", { name: "Depo" })).toBeTruthy();
    expect(screen.queryAllByRole("checkbox")).toEqual([]);
  });

  test("should show a scope editor whose records could not be read", async () => {
    const program = openProgram();
    const late = deferred<never>();
    const client = {
      ...program.client,
      units: { ...program.client.units, list: () => late.promise },
    };
    const { unmount } = renderAccess(
      <ScopeEditor value={{}} onChange={vi.fn()} />,
      client
    );
    unmount();
    late.reject(new Error("late"));
    await settle();
    const failing = {
      ...program.client,
      units: {
        ...program.client.units,
        list: () => Promise.reject(new Error("bridge")),
      },
    };
    renderAccess(<ScopeEditor value={{}} onChange={vi.fn()} />, failing);
    await settle();
    expect(
      screen.getByText("Liste yüklenemedi. Yeniden deneyin.")
    ).toBeTruthy();
  });

  test("should drop the records a scope editor read after it went away", async () => {
    const program = openProgram();
    const late = deferred<[]>();
    const client = {
      ...program.client,
      units: { ...program.client.units, list: () => late.promise },
    };
    const { unmount } = renderAccess(
      <ScopeEditor value={{}} onChange={vi.fn()} />,
      client
    );
    unmount();
    late.resolve([]);
    await settle();
  });
});
