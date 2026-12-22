import { DatabaseSync } from "node:sqlite";

import { defineTable } from "@handijitcom/data";
import {
  createDataContext,
  createStore,
  migrateDataTables,
} from "@handijitcom/data/sqlite";
import { describe, expect, test } from "vitest";

import {
  FAST_HASHER,
  openStore,
  openWithUsers,
  PERMISSIONS,
} from "../support/db";
import { refusal } from "../support/refusal";
import { isAccessError } from "../../lib/index";
import {
  ACCESS_SCHEMA_VERSION,
  ACCESS_TABLES,
  accessSchemaVersion,
  createAccessStore,
  createPeriodLockGuard,
  migrateAccessSchema,
} from "../../lib/sqlite";

const MINUTE = 60_000;

describe("the module's tables", () => {
  test("should migrate in one step, idempotently", () => {
    const db = new DatabaseSync(":memory:");
    migrateDataTables(db);
    expect(accessSchemaVersion(db)).toBe(0);
    expect(migrateAccessSchema(db)).toEqual({ from: 0, to: 1 });
    expect(migrateAccessSchema(db, { transaction: (run) => run() })).toEqual({
      from: 1,
      to: 1,
    });
    expect(accessSchemaVersion(db)).toBe(ACCESS_SCHEMA_VERSION);
    const tables = (
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'access_%' ORDER BY name"
        )
        .all() as { name: string }[]
    ).map((row) => row.name);
    expect(tables).toEqual(
      Object.values(ACCESS_TABLES)
        .map((table) => table.name)
        .sort()
    );
    expect(ACCESS_TABLES.user.localColumns).toEqual([
      "secret_hash",
      "failed_attempts",
      "locked_until",
      "last_sign_in_at",
      "recovery_key_hash",
    ]);
  });
});

describe("the store's options", () => {
  test("should refuse a programmer's mistake with a TypeError", () => {
    const db = new DatabaseSync(":memory:");
    migrateDataTables(db);
    migrateAccessSchema(db);
    const data = createDataContext(db);
    const make = (options: unknown) => () =>
      createAccessStore(
        data,
        options as Parameters<typeof createAccessStore>[1]
      );
    expect(make(null)).toThrow("options are required");
    expect(make({})).toThrow(
      "permissions is the program's permission registry"
    );
    expect(make({ permissions: PERMISSIONS, confirmMinutes: 0 })).toThrow(
      "confirmMinutes"
    );
    expect(make({ permissions: PERMISSIONS, roles: "x" })).toThrow(
      "roles is a list"
    );
    for (const role of [null, { key: "Bad Key" }, { key: "admin", name: "X" }])
      expect(make({ permissions: PERMISSIONS, roles: [role] })).toThrow(
        TypeError
      );
    expect(
      make({
        permissions: PERMISSIONS,
        roles: [
          { key: "a", name: "A", permissions: [] },
          { key: "a", name: "B", permissions: [] },
        ],
      })
    ).toThrow("given twice");
    expect(
      make({
        permissions: PERMISSIONS,
        roles: [{ key: "a", name: " ", permissions: [] }],
      })
    ).toThrow("needs a name");
    expect(
      make({ permissions: PERMISSIONS, roles: [{ key: "a", name: "A" }] })
    ).toThrow("lists its permissions");
    expect(
      make({
        permissions: PERMISSIONS,
        roles: [{ key: "a", name: "A", permissions: ["no.such"] }],
      })
    ).toThrow("does not declare");
    expect(
      make({
        permissions: PERMISSIONS,
        roles: [
          { key: "a", name: "A", permissions: [], limitedDimensions: ["x"] },
        ],
      })
    ).toThrow("limits a dimension");
    // Without dimensions or a hasher the defaults stand.
    const plain = createAccessStore(data, { permissions: PERMISSIONS });
    expect(plain.roles.ensureBuiltins()).toEqual({ added: 1 });
  });
});

describe("the opening password", () => {
  test("should be set, checked with a wait after wrong tries, and removed", () => {
    const { store, advance } = openWithUsers();
    expect(store.opening.status()).toEqual({ on: false });
    expect(store.opening.verify({ password: "x" })).toEqual({
      ok: true,
      message:
        "Açılış parolası belirlenmemiş; program parola sormadan açılıyor.",
    });
    expect(store.opening.set({ password: null })).toMatchObject({ ok: true });
    expect(() =>
      store.opening.set({ password: 5 as unknown as string })
    ).toThrow(TypeError);
    expect(store.opening.set({ password: "kisa" })).toMatchObject({
      code: "INVALID",
    });
    expect(store.opening.set({ password: "acilis-123" })).toEqual({
      ok: true,
      message:
        "Açılış parolası belirlendi; program her açılışta bu parolayı soracak.",
    });
    expect(store.opening.status()).toEqual({ on: true });
    for (let left = 4; left >= 1; left -= 1)
      expect(store.opening.verify({ password: "yanlis" })).toMatchObject({
        reason: "wrong_secret",
        attemptsLeft: left,
        message: `Açılış parolası yanlış. ${String(left)} deneme hakkınız kaldı.`,
      });
    expect(
      store.opening.verify({ password: 1 as unknown as string })
    ).toMatchObject({
      reason: "too_many_attempts",
      message:
        "Açılış parolası 5 kez yanlış girildi. 30 saniye sonra yeniden deneyin.",
    });
    expect(store.opening.verify({ password: "acilis-123" })).toMatchObject({
      reason: "too_many_attempts",
    });
    advance(MINUTE);
    expect(store.opening.verify({ password: "acilis-123" })).toEqual({
      ok: true,
      message: "Program açıldı.",
    });
    expect(store.opening.verify({ password: "acilis-123" }).ok).toBe(true);
    expect(store.opening.set({ password: null })).toEqual({
      ok: true,
      message: "Açılış parolası kaldırıldı; program parola sormadan açılacak.",
    });
    expect(store.opening.status()).toEqual({ on: false });
  });

  test("should make a hash of a lower cost again after a right password", () => {
    const { store, db, data } = openWithUsers();
    store.opening.set({ password: "acilis-123" });
    const rehashing = createAccessStore(data, {
      permissions: PERMISSIONS,
      hasher: {
        ...FAST_HASHER,
        needsRehash: () => true,
      },
    });
    const before = db.prepare("SELECT secret_hash FROM access_secret").get();
    expect(rehashing.opening.verify({ password: "acilis-123" }).ok).toBe(true);
    expect(
      db.prepare("SELECT secret_hash FROM access_secret").get()
    ).not.toEqual(before);
  });
});

describe("the administrator password", () => {
  test("should be set, changed with the current one and confirm a purpose", () => {
    const { store, db, now } = openWithUsers({ confirmMinutes: 10 });
    expect(store.adminPassword.status()).toEqual({ set: false });
    expect(
      store.adminPassword.verify({ password: "x", purpose: "records.delete" })
    ).toMatchObject({
      code: "WRONG_STATUS",
      reason: "no_secret",
      message:
        "Yönetici parolası belirlenmemiş. Önce Ayarlar ekranından bir yönetici parolası belirleyin.",
    });
    expect(() =>
      store.adminPassword.set({ password: 3 as unknown as string })
    ).toThrow(TypeError);
    expect(store.adminPassword.set({ password: "kisa" })).toMatchObject({
      code: "INVALID",
    });
    expect(store.adminPassword.set({ password: "onay-parola" })).toMatchObject({
      ok: true,
    });
    expect(store.adminPassword.status()).toEqual({ set: true });
    expect(store.adminPassword.set({ password: "yeni-onay-1" })).toMatchObject({
      code: "INVALID",
      message:
        "Yönetici parolasını değiştirmek için şu anki yönetici parolasını yazın.",
    });
    expect(
      store.adminPassword.set({ current: "", password: "yeni-onay-1" })
    ).toMatchObject({ code: "INVALID" });
    expect(
      store.adminPassword.set({ current: "yanlis", password: "yeni-onay-1" })
    ).toMatchObject({ reason: "wrong_secret" });
    expect(
      store.adminPassword.set({
        current: "onay-parola",
        password: "onay-parola",
      })
    ).toMatchObject({
      message: "Yeni yönetici parolası eskisiyle aynı olmasın.",
    });
    expect(
      store.adminPassword.set({
        current: "onay-parola",
        password: "yeni-onay-1",
      })
    ).toEqual({ ok: true, message: "Yönetici parolası değiştirildi." });
    expect(
      store.adminPassword.verify({ password: "x", purpose: "Records Delete" })
    ).toMatchObject({
      code: "INVALID",
      message: "Onaylanacak işlem tanınmıyor.",
    });
    expect(
      store.adminPassword.verify({ password: "x", purpose: "records.delete" })
    ).toMatchObject({ reason: "wrong_secret" });
    const confirmed = store.adminPassword.verify({
      password: "yeni-onay-1",
      purpose: "records.delete",
    });
    expect(confirmed).toMatchObject({
      ok: true,
      purpose: "records.delete",
      message:
        "Onaylandı; 10 dakika boyunca bu işlem için parola yeniden sorulmayacak.",
    });
    expect(
      confirmed.ok && Date.parse(confirmed.expiresAt) - now()
    ).toBeGreaterThanOrEqual(10 * MINUTE - 1000);
    // No hash ever reaches the journal.
    const journal = (
      db.prepare("SELECT changes FROM data_journal").all() as {
        changes: string;
      }[]
    )
      .map((row) => row.changes)
      .join("\n");
    expect(journal).toContain("access.admin_password_confirmed");
    expect(journal).not.toContain("scrypt$");
  });
});

describe("period locks", () => {
  test("should lock, move, lift and give back a domain's lock as one row", () => {
    const { store } = openWithUsers();
    expect(store.periods.list()).toEqual([]);
    const lock = store.periods.lock({
      domain: "workorder",
      through: "2026-10-31",
      reason: " Ekim kapandı ",
    });
    expect(lock).toMatchObject({
      domain: "workorder",
      lockedThrough: "2026-10-31",
      reason: "Ekim kapandı",
      version: 1,
    });
    expect(store.periods.lockedThrough("workorder")).toBe("2026-10-31");
    expect(store.periods.lockedThrough("treasury")).toBeNull();
    store.periods.lock({
      domain: "*",
      through: "2026-09-30",
      reason: 4 as unknown as string,
    });
    expect(store.periods.lockedThrough("treasury")).toBe("2026-09-30");
    expect(store.periods.isLocked("workorder", "2026-10-31")).toBe(true);
    expect(store.periods.isLocked("workorder", "2026-11-01")).toBe(false);
    const moved = store.periods.lock({
      domain: "workorder",
      through: "2026-11-30",
      version: 1,
    });
    expect(moved).toMatchObject({ version: 2, reason: "" });
    // Without the version the screen read, the lock moves over whatever is there.
    expect(
      store.periods.lock({ domain: "workorder", through: "2026-11-30" }).version
    ).toBe(2);
    expect(store.periods.list().map((each) => each.domain)).toEqual([
      "*",
      "workorder",
    ]);
    store.periods.unlock("workorder", 2);
    store.periods.unlock("workorder");
    expect(store.periods.lockedThrough("workorder")).toBe("2026-09-30");
    const back = store.periods.lock({
      domain: "workorder",
      through: "2026-12-31",
    });
    expect(back.id).toBe(lock.id);
    store.periods.unlock("*");
    expect(
      refusal(() =>
        store.periods.lock({ domain: "Belge", through: "2026-01-01" })
      )
    ).toMatchObject({ code: "INVALID", fields: ["domain"] });
    expect(
      refusal(() =>
        store.periods.lock({ domain: "workorder", through: "2026-13-01" })
      )
    ).toMatchObject({ code: "INVALID", fields: ["through"] });
    expect(() => store.periods.isLocked("workorder", "dün")).toThrow(TypeError);
  });

  test("should refuse a write dated in a closed period through data's hook", () => {
    const { store, db, data, hooks } = openWithUsers();
    db.exec(
      "CREATE TABLE workorder_order (id TEXT PRIMARY KEY, version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT, completed_on TEXT, due_on TEXT, note TEXT, secret TEXT)"
    );
    const table = defineTable({
      name: "workorder_order",
      prefix: "workorder_",
      class: "main",
      columns: {
        completed_on: { type: "date", nullable: true },
        due_on: { type: "date", nullable: true },
        note: { type: "text", nullable: true },
        secret: { type: "text", nullable: true, local: true },
      },
    });
    const orders = createStore(data, table);
    expect(() => createPeriodLockGuard(db, { tables: null as never })).toThrow(
      TypeError
    );
    for (const tables of [
      { BAD: "x" },
      { workorder_order: [] },
      { workorder_order: ["Bad"] },
      { workorder_order: 5 },
    ])
      expect(() =>
        createPeriodLockGuard(db, { tables: tables as never })
      ).toThrow("needs its day column");
    hooks.push(
      createPeriodLockGuard(db, {
        tables: { workorder_order: ["completed_on", "due_on"] },
        texts: { periods: { locked: "{date} kilitli ({through})." } },
      })
    );
    // Nothing locked: anything goes.
    const open = orders.insert({ completed_on: "2026-10-15", note: "a" });
    store.periods.lock({ domain: "workorder", through: "2026-10-31" });
    const error = (() => {
      try {
        orders.insert({ completed_on: "2026-11-02", due_on: "2026-10-20" });
      } catch (caught) {
        return caught;
      }
      return null;
    })();
    expect(isAccessError(error)).toBe(true);
    expect(error).toMatchObject({
      code: "PERIOD_LOCKED",
      message: "2026-10-20 kilitli (2026-10-31).",
      details: {
        table: "workorder_order",
        date: "2026-10-20",
        lockedThrough: "2026-10-31",
      },
    });
    // A change of a closed record, also of a field that is not its day, is refused.
    expect(() => orders.update(open.id as string, 1, { note: "b" })).toThrow(
      "kilitli"
    );
    // Moving an open record's day into the closed period is refused too.
    const later = orders.insert({ completed_on: "2026-11-05" });
    expect(() =>
      orders.update(later.id as string, 1, { completed_on: "2026-10-01" })
    ).toThrow("kilitli");
    expect(
      orders.update(later.id as string, 1, { completed_on: "2026-11-06" })
        .completed_on
    ).toBe("2026-11-06");
    // An undated record and a local column are not checked.
    expect(orders.insert({ note: "tarihsiz" }).note).toBe("tarihsiz");
    expect(orders.setLocal(open.id as string, { secret: "x" }).secret).toBe(
      "x"
    );
    // Another package's table is not listed, so not checked.
    expect(() =>
      createPeriodLockGuard(db, { tables: {} })({
        table: ACCESS_TABLES.role,
        op: "insert",
        row: {},
        previous: null,
      })
    ).not.toThrow();
    // A lock on another domain leaves this one open.
    store.periods.unlock("workorder");
    store.periods.lock({ domain: "treasury", through: "2026-12-31" });
    expect(orders.update(open.id as string, 1, { note: "c" }).note).toBe("c");
    // The default sentence names the day and the lock.
    store.periods.lock({ domain: "*", through: "2026-12-31" });
    const plain = createPeriodLockGuard(
      { prepare: (sql) => db.prepare(sql) },
      {
        tables: { workorder_order: "completed_on" },
      }
    );
    expect(() =>
      plain({
        table,
        op: "insert",
        row: { completed_on: "2026-12-01" },
        previous: null,
      })
    ).toThrow(
      "2026-12-01 tarihli kayıt kilitli dönemde (2026-12-31 ve öncesi kilitli). Yazmak için dönem kilidini bir yönetici kaldırmalı."
    );
  });
});

describe("the audit reading", () => {
  test("should page data's journal newest first, filtered", () => {
    const { store, setActor, adminId, techId, advance } = openWithUsers();
    setActor(adminId);
    advance(MINUTE);
    store.roles.save({ name: "Satış", permissions: [] });
    store.signIn({ code: "ALI", secret: "0000" });
    const all = store.audit.list();
    expect(all.more).toBe(false);
    expect(all.rows[0]).toMatchObject({
      actorUserId: techId,
      actorName: "Ali Demir",
      table: "access_user",
      op: "event",
      event: "access.sign_in_failed",
      changes: { event: "access.sign_in_failed", failed: 1 },
    });
    const byAdmin = store.audit.list({ userId: adminId, limit: 1 });
    expect(byAdmin).toMatchObject({
      more: true,
      rows: [{ table: "access_role", op: "insert", event: null }],
    });
    const older = store.audit.list({
      userId: adminId,
      before: byAdmin.rows[0]?.seq as number,
    });
    expect(older.rows.every((row) => row.actorUserId === adminId)).toBe(true);
    expect(
      store.audit.list({ roleId: "0190a000-0000-7000-8000-000000000000" }).rows
    ).toEqual([]);
    expect(
      store.audit.list({ table: "access_role" }).rows.map((row) => row.table)
    ).toContain("access_role");
    const at = all.rows[0]?.at as string;
    expect(store.audit.list({ from: at }).rows.length).toBeGreaterThan(0);
    expect(
      store.audit.list({ until: "2000-01-01T00:00:00.000Z" }).rows
    ).toEqual([]);
    expect(store.audit.tables()).toEqual(
      expect.arrayContaining(["access_role", "access_user"])
    );
    expect(store.audit.verify()).toMatchObject({ ok: true });
    for (const filter of [
      { limit: 0 },
      { limit: 501 },
      { table: "Bad Table" },
      { from: "dün" },
      { until: "yarın" },
      { before: 1.5 },
    ])
      expect(() => store.audit.list(filter)).toThrow(TypeError);
  });

  test("should read changes that are not an object as none", () => {
    const { store, data, db } = openStore();
    data.journal.append({
      table: "x_thing",
      rowId: "1",
      op: "event",
      version: null,
      changes: [] as unknown as Record<string, unknown>,
    });
    expect(store.audit.list({ table: "x_thing" }).rows[0]).toMatchObject({
      changes: {},
      event: null,
    });
    // A file edited by hand: its changes read as none, and the chain's check says so.
    db.prepare(
      "UPDATE data_journal SET changes = '{bad' WHERE table_name = 'x_thing'"
    ).run();
    expect(store.audit.list({ table: "x_thing" }).rows[0]?.changes).toEqual({});
  });
});
