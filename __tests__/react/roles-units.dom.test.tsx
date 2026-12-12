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
import { DIMENSIONS } from "../support/db";
import { violationsInBothThemes } from "../support/dom";
import { ACCESS_UNIT_TYPE, defineScopeDimensions } from "../../lib/index";
import { RolesScreen, UnitsScreen } from "../../lib/react";

beforeEach(stubLayout);
afterEach(() => {
  vi.restoreAllMocks();
});

describe("RolesScreen", () => {
  test("should list the roles and show the administrator read-only", async () => {
    const program = openProgram();
    renderAccess(<RolesScreen testId="roles" />, program.client);
    await settle();
    const grid = screen.getByRole("grid", { name: "Roller" });
    expect(within(grid).getByText("Her yetki")).toBeTruthy();
    expect(within(grid).getAllByText("Teknisyen")).toHaveLength(2);
    expect(within(grid).getAllByText("—").length).toBeGreaterThan(0);
    expect(await violationsInBothThemes()).toEqual([]);
    fireEvent.doubleClick(within(grid).getByText("Yönetici"));
    await settle();
    expect(
      (
        within(dialog()).getByLabelText(/^Rol adı/, {
          selector: "input",
        }) as HTMLInputElement
      ).readOnly
    ).toBe(true);
    expect(
      within(dialog()).queryByRole("button", { name: "Kaydet" })
    ).toBeNull();
    expect(within(dialog()).queryByRole("button", { name: "Sil" })).toBeNull();
    const closers = within(dialog()).getAllByRole("button", { name: "Kapat" });
    fireEvent.click(closers.at(-1) as HTMLElement);
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("should add a role with its permissions and limited dimensions, then remove it", async () => {
    const program = openProgram();
    renderAccess(<RolesScreen />, program.client);
    await settle();
    await press("Yeni rol");
    type(/^Rol adı/, "Muhasebe");
    type(/^Açıklama/, "Faturalar");
    fireEvent.click(within(dialog()).getByLabelText("Fatura görme"));
    fireEvent.click(within(dialog()).getByLabelText("Denetim kaydını görme"));
    fireEvent.click(within(dialog()).getByLabelText("Denetim kaydını görme"));
    fireEvent.click(within(dialog()).getByLabelText("Depo"));
    fireEvent.click(within(dialog()).getByLabelText("Şube"));
    fireEvent.click(within(dialog()).getByLabelText("Şube"));
    await press("Kaydet", dialog());
    const saved = program.store.roles
      .list()
      .find((role) => role.name === "Muhasebe");
    expect(saved).toMatchObject({
      description: "Faturalar",
      permissions: ["service.billing.read"],
      limitedDimensions: ["warehouse"],
    });
    expect(screen.getByText("Depo")).toBeTruthy();
    fireEvent.doubleClick(screen.getByText("Muhasebe"));
    await settle();
    await press("Sil", dialog());
    expect(screen.getByText("Muhasebe rolü silinecek.")).toBeTruthy();
    await press("Sil", dialog());
    expect(program.store.roles.get(saved?.id as string)).toBeUndefined();
  });

  test("should show a refused save and a refused removal", async () => {
    const program = openProgram();
    renderAccess(<RolesScreen />, program.client);
    await settle();
    await press("Yeni rol");
    await press("Kaydet", dialog());
    expect(
      within(dialog()).getAllByText("Rolün adını yazın.").length
    ).toBeGreaterThan(0);
    await press("Vazgeç", dialog());
    // A ready role cannot be removed: the window offers no removal.
    fireEvent.doubleClick(screen.getByText("Danışman"));
    await settle();
    expect(within(dialog()).queryByRole("button", { name: "Sil" })).toBeNull();
    await press("Vazgeç", dialog());
    const role = program.store.roles.save({ name: "Satış", permissions: [] });
    program.store.users.save({
      name: "Can",
      code: "CAN",
      roleId: role.id,
      secretKind: "pin",
      secret: "4444",
    });
    renderAccess(<RolesScreen />, program.client);
    await settle();
    const [, grid] = screen.getAllByRole("grid", { name: "Roller" });
    fireEvent.doubleClick(within(grid as HTMLElement).getByText("Satış"));
    await settle();
    await press("Sil", dialog());
    await press("Sil", dialog());
    expect(
      screen.getByText(
        "Bu rolde 1 kullanıcı var. Önce onlara başka bir rol verin."
      )
    ).toBeTruthy();
  });
});

const CHANNELS = defineScopeDimensions([
  ...DIMENSIONS.list(),
  { key: "channel", label: "Satış kanalı", valueType: ACCESS_UNIT_TYPE },
]);

describe("UnitsScreen", () => {
  test("should add, rename and remove the units of a kind", async () => {
    const program = openProgram({ dimensions: CHANNELS });
    renderAccess(<UnitsScreen testId="units" />, program.client, {
      dimensions: CHANNELS,
    });
    await settle();
    expect(screen.getByText("Bu türde birim yok.")).toBeTruthy();
    expect(await violationsInBothThemes()).toEqual([]);
    await press("Yeni şube");
    expect(
      within(dialog()).getByRole("heading", { name: "Yeni şube" })
    ).toBeTruthy();
    type(/^Ad/, "Merkez");
    await press("Kaydet", dialog());
    expect(screen.getByText("Merkez")).toBeTruthy();
    fireEvent.doubleClick(screen.getByText("Merkez"));
    await settle();
    // The edit title starts with the kind as declared.
    expect(
      within(dialog()).getByRole("heading", { name: "Şube düzenle" })
    ).toBeTruthy();
    type(/^Ad/, "Merkez Şube");
    await choose("Durum", "Pasif");
    await press("Kaydet", dialog());
    expect(screen.getByText("Pasif")).toBeTruthy();
    fireEvent.doubleClick(screen.getByText("Merkez Şube"));
    await settle();
    await press("Sil", dialog());
    await press("Sil", dialog());
    expect(program.store.units.list()).toEqual([]);
    await choose("Tür", "Satış kanalı");
    await press("Yeni satış kanalı");
    await press("Kaydet", dialog());
    expect(
      within(dialog()).getAllByText(/Birimin adını yazın/).length
    ).toBeGreaterThan(0);
    await press("Vazgeç", dialog());
  });

  test("should show a refused removal and a program without unit kinds", async () => {
    const program = openProgram();
    const unit = program.store.units.save({ kind: "branch", name: "Merkez" });
    program.store.users.setScopes(program.techId, [
      { dimension: "branch", valueId: unit.id },
    ]);
    renderAccess(<UnitsScreen />, program.client);
    await settle();
    expect(screen.getByText("1")).toBeTruthy();
    fireEvent.doubleClick(screen.getByText("Merkez"));
    await settle();
    await press("Sil", dialog());
    await press("Sil", dialog());
    expect(
      screen.getByText(/Bu birim 1 kullanıcının yetki kapsamında/)
    ).toBeTruthy();
    renderAccess(<UnitsScreen />, program.client, {
      dimensions: defineScopeDimensions([]),
    });
    await settle();
    expect(
      screen.getByText("Programda birim türü tanımlı değil.")
    ).toBeTruthy();
  });
});
