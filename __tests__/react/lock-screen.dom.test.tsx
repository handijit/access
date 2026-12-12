import { screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { ADMIN_PASSWORD } from "../support/db";
import {
  openProgram,
  press,
  renderAccess,
  settle,
  type,
} from "../support/client";
import { violationsInBothThemes } from "../support/dom";
import { LockScreen } from "../../lib/react";
import type { AccessClient } from "../../lib/index";

const text = (value: string | RegExp): HTMLElement => screen.getByText(value);

describe("LockScreen", () => {
  test("should sign a user in from the tiles", async () => {
    const program = openProgram();
    const onOpen = vi.fn();
    renderAccess(<LockScreen onOpen={onOpen} testId="lock" />, program.client);
    expect(text("Kullanıcılar okunuyor…")).toBeTruthy();
    await settle();
    expect(screen.getByRole("heading", { name: "Giriş" })).toBeTruthy();
    expect(await violationsInBothThemes()).toEqual([]);
    await press(/Ali Demir/);
    type(/^PIN/, "0000");
    await press("Giriş yap");
    expect(text("PIN yanlış. 4 deneme hakkınız kaldı.")).toBeTruthy();
    await press("Geri");
    await press(/Ayşe Yılmaz/);
    type(/^Parola/, ADMIN_PASSWORD);
    await press("Giriş yap");
    expect(onOpen).toHaveBeenCalledWith(
      expect.objectContaining({
        user: expect.objectContaining({ code: "AYSE" }),
      })
    );
  });

  test("should open at once while users are off", async () => {
    const program = openProgram();
    program.store.disableAll({
      userId: program.adminId,
      password: ADMIN_PASSWORD,
    });
    const onOpen = vi.fn();
    renderAccess(<LockScreen onOpen={onOpen} />, program.client);
    await settle();
    expect(onOpen).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false })
    );
    expect(text("Etkin kullanıcı yok.")).toBeTruthy();
  });

  test("should show a failed read and read again", async () => {
    const program = openProgram();
    const status = vi
      .fn<AccessClient["session"]["status"]>()
      .mockRejectedValueOnce(new Error("disk"))
      .mockImplementation(program.client.session.status);
    const client = {
      ...program.client,
      session: { ...program.client.session, status },
    };
    renderAccess(<LockScreen onOpen={vi.fn()} />, client);
    await settle();
    expect(text("Liste yüklenemedi. Yeniden deneyin.")).toBeTruthy();
    await press("Geri");
    expect(screen.getByRole("button", { name: /Ali Demir/ })).toBeTruthy();
  });

  test("should unlock a locked session", async () => {
    const program = openProgram();
    await program.session.refresh();
    await program.session.signIn({ code: "ALI", secret: "1234" });
    program.session.lock();
    const onOpen = vi.fn();
    renderAccess(<LockScreen onOpen={onOpen} />, program.client);
    await settle();
    expect(text("Ali Demir için kilitli")).toBeTruthy();
    type(/^PIN/, "9999");
    await press("Kilidi aç");
    expect(text(/PIN yanlış/)).toBeTruthy();
    type(/^PIN/, "1234");
    await press("Kilidi aç");
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  test("should let another user in at a locked session", async () => {
    const program = openProgram();
    await program.session.refresh();
    await program.session.signIn({ code: "ALI", secret: "1234" });
    program.session.lock();
    renderAccess(<LockScreen onOpen={vi.fn()} />, program.client);
    await settle();
    await press("Başka kullanıcı");
    expect(screen.getByRole("button", { name: /Ayşe Yılmaz/ })).toBeTruthy();
  });

  test("should show why another user could not be let in", async () => {
    const program = openProgram();
    await program.session.refresh();
    await program.session.signIn({ code: "ALI", secret: "1234" });
    program.session.lock();
    const client = {
      ...program.client,
      session: {
        ...program.client.session,
        signOut: () => Promise.reject(new Error("bridge")),
      },
    };
    renderAccess(<LockScreen onOpen={vi.fn()} />, client);
    await settle();
    await press("Başka kullanıcı");
    expect(text("İşlem tamamlanamadı. Yeniden deneyin.")).toBeTruthy();
  });

  test("should ask the opening password first", async () => {
    const program = openProgram();
    program.store.opening.set({ password: "acilis-123" });
    const onOpen = vi.fn();
    renderAccess(<LockScreen onOpen={onOpen} />, program.client);
    await settle();
    expect(
      screen.getByRole("heading", { name: "Açılış parolası" })
    ).toBeTruthy();
    type(/^Açılış parolası/, "yanlis");
    await press("Programı aç");
    expect(text(/Açılış parolası yanlış/)).toBeTruthy();
    type(/^Açılış parolası/, "acilis-123");
    await press("Programı aç");
    expect(screen.getByRole("button", { name: /Ali Demir/ })).toBeTruthy();
    expect(onOpen).not.toHaveBeenCalled();
  });

  test("should let a user set a secret on a new computer", async () => {
    const program = openProgram();
    program.db
      .prepare("UPDATE access_user SET secret_hash = NULL WHERE id = ?")
      .run(program.techId);
    renderAccess(<LockScreen onOpen={vi.fn()} />, program.client);
    await settle();
    await press(/Ali Demir/);
    expect(
      screen.getByRole("heading", {
        name: "Ali Demir: bu bilgisayarda yeni PIN",
      })
    ).toBeTruthy();
    type(/^Yeni PIN \(tekrar\)/, "4321");
    type(/^Yeni PIN(?! \(tekrar\))/, "4322");
    await press("Belirle");
    expect(text("İki giriş aynı değil.")).toBeTruthy();
    type(/^Yeni PIN(?! \(tekrar\))/, "4321");
    await press("Belirle");
    expect(text(/yöneticinin onayı gerekiyor/)).toBeTruthy();
    type("Onaylayan yöneticinin kodu", " AYSE ");
    type("Onaylayan yöneticinin parolası", ADMIN_PASSWORD);
    await press("Belirle");
    expect(text("PIN belirlendi; giriş yapabilirsiniz.")).toBeTruthy();
    // The secret form follows, for the user to sign in.
    expect(screen.getByRole("button", { name: "Giriş yap" })).toBeTruthy();
    await press("Geri");
    await press(/Ali Demir/);
    expect(screen.getByRole("button", { name: "Giriş yap" })).toBeTruthy();
  });

  test("should show a claim's failure on the bridge", async () => {
    const program = openProgram();
    program.db.prepare("UPDATE access_user SET secret_hash = NULL").run();
    const client = {
      ...program.client,
      session: {
        ...program.client.session,
        claimSecret: () => Promise.reject(new Error("bridge")),
      },
    };
    renderAccess(<LockScreen onOpen={vi.fn()} />, client);
    await settle();
    await press(/Ayşe Yılmaz/);
    await press("Geri");
    await press(/Ali Demir/);
    await press("Belirle");
    expect(text("İşlem tamamlanamadı. Yeniden deneyin.")).toBeTruthy();
  });

  test("should set a new administrator password with the recovery key", async () => {
    const program = openProgram();
    const made = program.store.recovery.create({ userId: program.adminId });
    if (!made.ok) throw new Error("no key");
    renderAccess(<LockScreen onOpen={vi.fn()} />, program.client);
    await settle();
    await press("Yönetici parolamı unuttum");
    expect(
      screen.getByRole("heading", { name: "Kurtarma anahtarıyla yeni parola" })
    ).toBeTruthy();
    type(/^Kurtarma anahtarı/, "AAAAA");
    type(/^Yeni parola/, "yeni-parola-1");
    await press("Parolayı yenile");
    expect(text(/Kurtarma anahtarı yanlış/)).toBeTruthy();
    type(/^Kurtarma anahtarı/, made.key);
    await press("Parolayı yenile");
    expect(text(/Yönetici parolası yenilendi/)).toBeTruthy();
    expect(
      program.store.signIn({ code: "AYSE", secret: "yeni-parola-1" }).ok
    ).toBe(true);
  });

  test("should show a recovery's failure on the bridge", async () => {
    const program = openProgram();
    program.store.recovery.create({ userId: program.adminId });
    const fail = () => Promise.reject(new Error("bridge"));
    const client = {
      ...program.client,
      session: { ...program.client.session, recoveryAdmins: fail },
    };
    renderAccess(<LockScreen onOpen={vi.fn()} />, client);
    await settle();
    await press("Yönetici parolamı unuttum");
    expect(text("İşlem tamamlanamadı. Yeniden deneyin.")).toBeTruthy();
    // No administrator to choose: nothing is sent.
    await press("Parolayı yenile");
    expect(text("İşlem tamamlanamadı. Yeniden deneyin.")).toBeTruthy();
  });

  test("should show a failed recovery call", async () => {
    const program = openProgram();
    program.store.recovery.create({ userId: program.adminId });
    const client = {
      ...program.client,
      session: {
        ...program.client.session,
        recover: () => Promise.reject(new Error("bridge")),
      },
    };
    renderAccess(<LockScreen onOpen={vi.fn()} />, client);
    await settle();
    await press("Yönetici parolamı unuttum");
    await press("Parolayı yenile");
    expect(text("İşlem tamamlanamadı. Yeniden deneyin.")).toBeTruthy();
  });

  test("should show a sign-in's failure on the bridge", async () => {
    const program = openProgram();
    const client = {
      ...program.client,
      session: {
        ...program.client.session,
        signIn: () => Promise.reject(new Error("bridge")),
      },
    };
    renderAccess(<LockScreen onOpen={vi.fn()} />, client);
    await settle();
    await press(/Ali Demir/);
    await press("Giriş yap");
    expect(text("İşlem tamamlanamadı. Yeniden deneyin.")).toBeTruthy();
  });
});
