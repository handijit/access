import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  choose,
  dialog,
  openProgram,
  press,
  renderAccess,
  settle,
  stubLayout,
  type,
} from "../support/client";
import { ADMIN_PASSWORD, recordId } from "../support/db";
import { violationsInBothThemes } from "../support/dom";
import { RecoveryKeyDialog, UsersScreen } from "../../lib/react";

beforeEach(stubLayout);
afterEach(() => {
  vi.restoreAllMocks();
});

const WAREHOUSES = async (dimension: string) =>
  dimension === "warehouse"
    ? [
        { id: recordId(1), label: "Ana depo" },
        { id: recordId(2), label: "Yedek depo" },
      ]
    : [];

describe("UsersScreen", () => {
  test("should list users with their role, status, secret and last sign-in", async () => {
    const program = openProgram();
    program.store.signIn({ code: "ALI", secret: "1234" });
    program.db
      .prepare("UPDATE access_user SET secret_hash = NULL WHERE id = ?")
      .run(program.adminId);
    renderAccess(<UsersScreen testId="users" />, program.client);
    await settle();
    const grid = screen.getByRole("grid", { name: "Kullanıcılar" });
    expect(within(grid).getByText("Ali Demir")).toBeTruthy();
    expect(within(grid).getByText("Teknisyen")).toBeTruthy();
    expect(within(grid).getAllByText("Etkin")).toHaveLength(2);
    expect(
      within(grid).getByText("Bu bilgisayarda PIN ya da parola yok")
    ).toBeTruthy();
    expect(within(grid).getByText("Evet")).toBeTruthy();
    expect(within(grid).getByText("—")).toBeTruthy();
    expect(await violationsInBothThemes()).toEqual([]);
  });

  test("should add a user with scopes, and keep the user when the scopes fail", async () => {
    const program = openProgram();
    let failScopes = true;
    const client = {
      ...program.client,
      users: {
        ...program.client.users,
        setScopes: async (
          ...args: Parameters<typeof program.client.users.setScopes>
        ) => {
          if (failScopes) {
            failScopes = false;
            throw new Error("bridge");
          }
          return program.client.users.setScopes(...args);
        },
      },
    };
    const branch = program.store.units.save({ kind: "branch", name: "Merkez" });
    program.store.units.save({
      kind: "branch",
      name: "Eski",
      status: "passive",
    });
    renderAccess(<UsersScreen />, client, { scopeOptions: WAREHOUSES });
    await settle();
    await press("Yeni kullanıcı");
    expect(
      within(dialog()).getByRole("heading", { name: "Yeni kullanıcı" })
    ).toBeTruthy();
    type(/^Ad/, "Can Kaya");
    type(/^Kısa kod/, "CAN");
    await choose("Rol", "Danışman");
    await choose("Giriş türü", "Parola");
    type(/^PIN ya da parola/, "can-parola");
    await choose("Durum", "Etkin");
    expect(within(dialog()).queryByText("Eski")).toBeNull();
    fireEvent.click(within(dialog()).getByLabelText("Merkez"));
    fireEvent.click(within(dialog()).getByLabelText("Ana depo"));
    fireEvent.click(within(dialog()).getByLabelText("Yedek depo"));
    fireEvent.click(within(dialog()).getByLabelText("Yedek depo"));
    await press("Kaydet", dialog());
    expect(
      within(dialog()).getByText("İşlem tamamlanamadı. Yeniden deneyin.")
    ).toBeTruthy();
    // The second try changes the user the first one added.
    await press("Kaydet", dialog());
    expect(screen.queryByRole("dialog")).toBeNull();
    const can = program.store.users.list().find((user) => user.code === "CAN");
    expect(can).toMatchObject({
      roleName: "Danışman",
      secretKind: "password",
      scopes: { branch: [branch.id], warehouse: [recordId(1)] },
    });
  });

  test("should show a refused save in the dialog", async () => {
    const program = openProgram();
    renderAccess(<UsersScreen />, program.client);
    await settle();
    await press("Yeni kullanıcı");
    type(/^Ad/, "Can");
    type(/^Kısa kod/, "ali");
    type(/^PIN ya da parola/, "4444");
    await press("Kaydet", dialog());
    expect(
      within(dialog()).getAllByText(
        'Bu kod "Ali Demir" kullanıcısında kayıtlı.'
      ).length
    ).toBeGreaterThan(0);
    await press("Vazgeç", dialog());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("should open a user, remove them, or fail to", async () => {
    const program = openProgram();
    const client = {
      ...program.client,
      users: {
        ...program.client.users,
        remove: vi
          .fn(program.client.users.remove)
          .mockRejectedValueOnce(new Error("bridge")),
      },
    };
    renderAccess(<UsersScreen />, client);
    await settle();
    fireEvent.doubleClick(screen.getByText("Ali Demir"));
    await settle();
    expect(
      within(dialog()).getByRole("heading", { name: "Kullanıcıyı düzenle" })
    ).toBeTruthy();
    expect(
      within(dialog()).queryByRole("button", { name: "Kurtarma anahtarı" })
    ).toBeNull();
    await press("Sil", dialog());
    expect(
      screen.getByText("Ali Demir silinecek; geçmişi denetim kaydında kalır.")
    ).toBeTruthy();
    await press("Vazgeç", dialog());
    await press("Sil", dialog());
    await press("Sil", dialog());
    expect(
      screen.getByText("İşlem tamamlanamadı. Yeniden deneyin.")
    ).toBeTruthy();
    await press("Sil", dialog());
    await press("Sil", dialog());
    expect(program.store.users.get(program.techId)).toBeUndefined();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("should make an administrator's recovery key from the user's window", async () => {
    const program = openProgram();
    renderAccess(<UsersScreen />, program.client);
    await settle();
    fireEvent.doubleClick(screen.getByText("Ayşe Yılmaz"));
    await settle();
    await press("Kurtarma anahtarı", dialog());
    await press("Anahtar oluştur", dialog());
    expect(
      within(dialog()).getByText(/^([0-9A-Z]{5}-){5}[0-9A-Z]{5}$/)
    ).toBeTruthy();
    const closers = within(dialog()).getAllByRole("button", { name: "Kapat" });
    fireEvent.click(closers.at(-1) as HTMLElement);
    await settle();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });
});

describe("RecoveryKeyDialog", () => {
  test("should ask the password for a new key in place of the old", async () => {
    const program = openProgram();
    program.store.recovery.create({ userId: program.adminId });
    const onCreated = vi.fn();
    const onClose = vi.fn();
    renderAccess(
      <RecoveryKeyDialog
        userId={program.adminId}
        hasKey
        onCreated={onCreated}
        onClose={onClose}
      />,
      program.client
    );
    type(/^Yönetici parolanız/, "yanlis");
    await press("Yeni anahtar oluştur");
    expect(screen.getByText(/Parola yanlış/)).toBeTruthy();
    type(/^Yönetici parolanız/, ADMIN_PASSWORD);
    await press("Yeni anahtar oluştur");
    expect(onCreated).toHaveBeenCalled();
    const closers = within(dialog()).getAllByRole("button", { name: "Kapat" });
    fireEvent.click(closers.at(-1) as HTMLElement);
    expect(onClose).toHaveBeenCalled();
  });

  test("should show a failure on the bridge and close without a key", async () => {
    const program = openProgram();
    const onClose = vi.fn();
    const client = {
      ...program.client,
      recovery: { create: () => Promise.reject(new Error("bridge")) },
    };
    renderAccess(
      <RecoveryKeyDialog
        userId={program.adminId}
        hasKey={false}
        onClose={onClose}
      />,
      client
    );
    await press("Anahtar oluştur");
    expect(
      screen.getByText("İşlem tamamlanamadı. Yeniden deneyin.")
    ).toBeTruthy();
    await press("Vazgeç");
    expect(onClose).toHaveBeenCalled();
  });
});
