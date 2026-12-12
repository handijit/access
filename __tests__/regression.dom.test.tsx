import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  dialog,
  openProgram,
  press,
  renderAccess,
  settle,
  stubLayout,
  type,
} from "./support/client";
import { ADMIN_PASSWORD } from "./support/db";
import { createSecretHasher } from "../lib/node";
import { LockScreen, UnitsScreen, UsersScreen } from "../lib/react";

beforeEach(stubLayout);
afterEach(() => {
  vi.restoreAllMocks();
});

// Each test is named after a fault the 0.1.2 archive had, and fails when its fix is reverted.
describe("1.0.0", () => {
  test("should hash in a page's realm, where a Buffer is no instance of its Uint8Array", () => {
    const hasher = createSecretHasher({
      cost: 2,
      blockSize: 1,
      parallelization: 1,
    });
    expect(hasher.verify("x", hasher.hash("x"))).toBe(true);
  });

  test("should change the user it added when the scopes failed, not add them again", async () => {
    const program = openProgram();
    let fail = true;
    const client = {
      ...program.client,
      users: {
        ...program.client.users,
        setScopes: async (
          ...args: Parameters<typeof program.client.users.setScopes>
        ) => {
          if (fail) {
            fail = false;
            throw new Error("bridge");
          }
          return program.client.users.setScopes(...args);
        },
      },
    };
    renderAccess(<UsersScreen />, client);
    await settle();
    await press("Yeni kullanıcı");
    type(/^Ad/, "Can");
    type(/^Kısa kod/, "CAN");
    type(/^PIN ya da parola/, "4321");
    await press("Kaydet", dialog());
    await press("Kaydet", dialog());
    expect(
      screen.queryByText(/Bu kod "Can" kullanıcısında kayıtlı/)
    ).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("should start a unit's edit title with the kind as declared", async () => {
    const program = openProgram();
    program.store.units.save({ kind: "branch", name: "Merkez" });
    renderAccess(<UnitsScreen />, program.client);
    await settle();
    fireEvent.doubleClick(screen.getByText("Merkez"));
    await settle();
    expect(
      within(dialog()).getByRole("heading", { name: "Şube düzenle" })
    ).toBeTruthy();
  });

  test("should ask for the secret, not a second claim, after a claim on a new computer", async () => {
    const program = openProgram();
    program.db
      .prepare("UPDATE access_user SET secret_hash = NULL WHERE id = ?")
      .run(program.techId);
    renderAccess(<LockScreen onOpen={vi.fn()} />, program.client);
    await settle();
    await press(/Ali Demir/);
    type(/^Yeni PIN \(tekrar\)/, "4321");
    type(/^Yeni PIN(?! \(tekrar\))/, "4321");
    type("Onaylayan yöneticinin kodu", "AYSE");
    type("Onaylayan yöneticinin parolası", ADMIN_PASSWORD);
    await press("Belirle");
    await press("Geri");
    await press(/Ali Demir/);
    expect(screen.getByRole("button", { name: "Giriş yap" })).toBeTruthy();
  });
});
