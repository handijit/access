import {
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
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
import { violationsInBothThemes } from "../support/dom";
import {
  ACCESS_SCREEN_TEXTS,
  AccessTextsProvider,
  AdminPasswordDialog,
  AuditScreen,
  PeriodLockScreen,
  useAccess,
  useAccessTexts,
} from "../../lib/react";
import { dayStart } from "../../lib/react/provider/day-span";

beforeEach(stubLayout);
afterEach(() => {
  vi.restoreAllMocks();
});

describe("PeriodLockScreen", () => {
  test("should lock a domain, move its lock and lift it", async () => {
    const program = openProgram();
    renderAccess(<PeriodLockScreen testId="periods" />, program.client, {
      domains: [
        { value: "*", label: "Hepsi" },
        { value: "workorder", label: "İş emirleri" },
      ],
    });
    await settle();
    expect(screen.getByText("Kilitli dönem yok.")).toBeTruthy();
    expect(await violationsInBothThemes()).toEqual([]);
    await press("Dönem kilitle");
    await choose("Alan", "İş emirleri");
    type(/^Kilitli son gün/, "2026-10-31");
    type(/^Gerekçe/, "Ekim kapandı");
    await press("Kaydet", dialog());
    expect(screen.getByText("31.10.2026")).toBeTruthy();
    expect(screen.getByText("Ekim kapandı")).toBeTruthy();
    fireEvent.doubleClick(screen.getByText("İş emirleri"));
    await settle();
    expect(
      within(dialog()).getByRole("heading", { name: "Kilidi taşı" })
    ).toBeTruthy();
    type(/^Gerekçe/, "");
    type(/^Kilitli son gün/, "2026-11-30");
    await press("Kaydet", dialog());
    expect(screen.getByText("30.11.2026")).toBeTruthy();
    await press("Kilidi kaldır", screen.getByRole("grid"));
    expect(
      screen.getByText(
        "İş emirleri için 30.11.2026 ve öncesi yeniden yazılabilir olacak."
      )
    ).toBeTruthy();
    await press("Kilidi kaldır", dialog());
    expect(program.store.periods.list()).toEqual([]);
  });

  test("should show a refused lock and a failed lift", async () => {
    const program = openProgram();
    program.store.periods.lock({ domain: "stock", through: "2026-01-31" });
    const client = {
      ...program.client,
      periods: {
        ...program.client.periods,
        unlock: () => Promise.reject(new Error("bridge")),
      },
    };
    renderAccess(<PeriodLockScreen />, client);
    await settle();
    expect(screen.getByText("stock")).toBeTruthy();
    await press("Dönem kilitle");
    await press("Kaydet", dialog());
    expect(
      within(dialog()).getAllByText(
        "Kilit tarihi geçerli bir gün olmalı (YYYY-AA-GG)."
      ).length
    ).toBeGreaterThan(0);
    await press("Vazgeç", dialog());
    await press("Kilidi kaldır", screen.getByRole("grid"));
    await press("Kilidi kaldır", dialog());
    expect(
      screen.getByText("İşlem tamamlanamadı. Yeniden deneyin.")
    ).toBeTruthy();
  });
});

describe("AuditScreen", () => {
  test("should list the journal with its filters, pages and the chain's check", async () => {
    const program = openProgram();
    program.setActor(program.adminId);
    program.store.roles.save({ name: "Satış", permissions: [] });
    program.store.signIn({ code: "ALI", secret: "0000" });
    program.setActor(null);
    program.store.units.save({ kind: "branch", name: "Merkez" });
    renderAccess(<AuditScreen testId="audit" />, program.client, {
      tableLabel: (table) => (table === "access_role" ? "Roller" : table),
      eventLabel: (event) => `olay ${event}`,
    });
    await settle();
    const grid = screen.getByRole("grid", { name: "Denetim" });
    expect(within(grid).getByText("olay access.sign_in_failed")).toBeTruthy();
    expect(within(grid).getAllByText("Sistem").length).toBeGreaterThan(0);
    expect(within(grid).getAllByText("Ekleme").length).toBeGreaterThan(0);
    expect(await violationsInBothThemes()).toEqual([]);
    await choose("Kullanıcı", "Ayşe Yılmaz");
    expect(
      within(screen.getByRole("grid")).getAllByText("Ayşe Yılmaz").length
    ).toBeGreaterThan(0);
    await choose("Kullanıcı", "Tümü");
    await choose("Rol", "Teknisyen");
    await choose("Rol", "Tümü");
    await choose("Tablo", "Roller");
    expect(
      within(screen.getByRole("grid")).getAllByText("Roller").length
    ).toBeGreaterThan(0);
    await choose("Tablo", "Tümü");
    type(/^Başlangıç günü/, "2026-12-01");
    type(/^Bitiş günü/, "2026-12-01");
    await settle();
    expect(
      within(screen.getByRole("grid")).getAllByRole("row").length
    ).toBeGreaterThan(1);
    type(/^Başlangıç günü/, "2027-01-01");
    await settle();
    expect(screen.getByText("Bu süzgeçle kayıt yok.")).toBeTruthy();
    await press("Zinciri doğrula");
    expect(
      screen.getByText(/Denetim kaydı bütün: \d+ satır doğrulandı./)
    ).toBeTruthy();
  });

  test("should fetch older pages and tell a broken chain", async () => {
    const program = openProgram();
    for (let index = 0; index < 5; index += 1)
      program.store.signIn({ code: "ALI", secret: "1234" });
    const list = vi.fn(program.client.audit.list);
    let pages = 0;
    const client = {
      ...program.client,
      audit: {
        ...program.client.audit,
        // Two rows a page, so the screen asks for the older ones.
        list: async (filter?: Parameters<typeof list>[0]) => {
          pages += 1;
          if (pages === 2) throw new Error("bridge");
          return list({ ...filter, limit: 2 });
        },
        verify: async () => ({
          ok: false as const,
          seq: 3,
          problem: "hash" as const,
        }),
      },
    };
    renderAccess(<AuditScreen />, client);
    await settle();
    // The rows do not fill the view: the table asked for the next page itself, which failed.
    expect(
      screen.getByText("İşlem tamamlanamadı. Yeniden deneyin.")
    ).toBeTruthy();
    await press("Daha eski kayıtlar");
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ before: expect.any(Number) })
    );
    await press("Zinciri doğrula");
    expect(
      screen.getByText(
        "Denetim kaydı 3. satırda bozulmuş; kayıt sonradan değiştirilmiş olabilir."
      )
    ).toBeTruthy();
  });

  test("should show a failed check", async () => {
    const program = openProgram();
    const client = {
      ...program.client,
      audit: {
        ...program.client.audit,
        verify: () => Promise.reject(new Error("bridge")),
      },
    };
    renderAccess(<AuditScreen />, client);
    await settle();
    await press("Zinciri doğrula");
    expect(
      screen.getByText("İşlem tamamlanamadı. Yeniden deneyin.")
    ).toBeTruthy();
  });
});

describe("AdminPasswordDialog", () => {
  test("should confirm a purpose with the administrator password", async () => {
    const program = openProgram();
    program.store.adminPassword.set({ password: "onay-parola" });
    const onConfirmed = vi.fn();
    const onClose = vi.fn();
    renderAccess(
      <AdminPasswordDialog
        purpose="records.delete"
        description="12 kayıt silinecek"
        onConfirmed={onConfirmed}
        onClose={onClose}
      />,
      program.client
    );
    expect(screen.getByText("12 kayıt silinecek")).toBeTruthy();
    type(/^Yönetici parolası/, "yanlis");
    await press("Onayla");
    expect(screen.getByText(/Yönetici parolası yanlış/)).toBeTruthy();
    type(/^Yönetici parolası/, "onay-parola");
    await press("Onayla");
    expect(onConfirmed).toHaveBeenCalledWith({
      purpose: "records.delete",
      expiresAt: expect.stringMatching(/Z$/),
    });
    await press("Vazgeç");
    expect(onClose).toHaveBeenCalled();
  });

  test("should show a failure on the bridge", async () => {
    const program = openProgram();
    const client = {
      ...program.client,
      adminPassword: { verify: () => Promise.reject(new Error("bridge")) },
    };
    renderAccess(
      <AdminPasswordDialog
        purpose="a.b"
        onConfirmed={vi.fn()}
        onClose={vi.fn()}
      />,
      client
    );
    await press("Onayla");
    expect(
      screen.getByText("İşlem tamamlanamadı. Yeniden deneyin.")
    ).toBeTruthy();
  });
});

describe("the provider and the words", () => {
  test("should refuse a screen outside the provider and take a program's words", () => {
    expect(() => renderHook(() => useAccess())).toThrow(
      "wrap the access screens in <AccessProvider>"
    );
    const { result } = renderHook(() => useAccessTexts(), {
      wrapper: ({ children }) => (
        <AccessTextsProvider texts={{ lock: { title: "Oturum aç" } }}>
          {children}
        </AccessTextsProvider>
      ),
    });
    expect(result.current.lock.title).toBe("Oturum aç");
    expect(result.current.lock.signIn).toBe(ACCESS_SCREEN_TEXTS.lock.signIn);
    render(<p>boş</p>);
  });

  test("should start a day in the company's time zone", () => {
    expect(dayStart("2026-12-01", "Europe/Istanbul")).toBe(
      "2026-11-30T21:00:00.000Z"
    );
    expect(dayStart("2026-12-31", "Europe/Istanbul", true)).toBe(
      "2026-12-31T21:00:00.000Z"
    );
    expect(dayStart("2026-03-29", "Europe/Berlin", true)).toBe(
      "2026-03-29T22:00:00.000Z"
    );
    expect(dayStart("", "Europe/Istanbul")).toBeNull();
  });
});
