import { DatabaseSync } from "node:sqlite";

import { createDataContext, migrateDataTables } from "@handijitcom/data/sqlite";
import type { DataContext, WriteEvent } from "@handijitcom/data/sqlite";

import {
  ACCESS_PERMISSIONS,
  ACCESS_UNIT_TYPE,
  defineScopeDimensions,
  definePermissions,
  mergePermissions,
} from "../../lib/index";
import type { ScopeRegistry } from "../../lib/index";
import { createSecretHasher } from "../../lib/node";
import {
  builtinRoleId,
  createAccessStore,
  migrateAccessSchema,
} from "../../lib/sqlite";
import type { AccessStore, AccessStoreOptions } from "../../lib/sqlite";

/** The program's permissions in the tests: access's own and a service engine's. */
const PERMISSIONS = mergePermissions(
  ACCESS_PERMISSIONS,
  definePermissions([
    {
      key: "service.workorder.read",
      label: "İş emirlerini görme",
      group: "Servis",
    },
    {
      key: "service.workorder.write",
      label: "İş emri yazma",
      group: "Servis",
    },
    { key: "service.billing.read", label: "Fatura görme" },
  ])
);

/** A branch access keeps and a warehouse of `domain-stock`, a technician of `domain-employee`. */
const DIMENSIONS: ScopeRegistry = defineScopeDimensions([
  { key: "branch", label: "Şube", valueType: ACCESS_UNIT_TYPE },
  { key: "warehouse", label: "Depo", valueType: "stock.warehouse" },
  { key: "technician", label: "Teknisyen", valueType: "employee.employee" },
]);

/** The cheapest scrypt cost: the tests check the flows, not the hash's strength. */
const FAST_HASHER = createSecretHasher({
  cost: 2,
  blockSize: 1,
  parallelization: 1,
});

/** An id of another package's record (a warehouse, an employee). */
const recordId = (n: number): string =>
  `0190a000-0000-7000-8000-${String(n).padStart(12, "0")}`;

type Opened = {
  db: DatabaseSync;
  data: DataContext;
  store: AccessStore;
  /** Who the journal names for a write. */
  setActor: (id: string | null) => void;
  /** Moves the clock forward by `ms`. */
  advance: (ms: number) => void;
  /** The clock now, epoch ms. */
  now: () => number;
  /** The writes the data context saw (for a `beforeWrite` hook in a test). */
  hooks: ((event: WriteEvent) => void)[];
};

const START = Date.parse("2026-12-01T09:00:00.000Z");

/** A fresh file with data's and access's tables and a store with the built-in roles. */
const openStore = (options: Partial<AccessStoreOptions> = {}): Opened => {
  const db = new DatabaseSync(":memory:");
  let actor: string | null = null;
  let clock = START;
  const hooks: ((event: WriteEvent) => void)[] = [];
  migrateDataTables(db);
  migrateAccessSchema(db);
  const data = createDataContext(db, {
    actor: () => actor,
    now: () => clock,
    beforeWrite: (event) => {
      for (const hook of hooks) hook(event);
    },
  });
  const store = createAccessStore(data, {
    permissions: PERMISSIONS,
    dimensions: DIMENSIONS,
    hasher: FAST_HASHER,
    roles: [
      {
        key: "technician",
        name: "Teknisyen",
        permissions: ["service.workorder.read"],
        limitedDimensions: ["technician"],
      },
      {
        key: "counter",
        name: "Danışman",
        description: "Tezgâh",
        permissions: ["service.workorder.read", "service.workorder.write"],
      },
    ],
    ...options,
  });
  store.roles.ensureBuiltins();
  return {
    db,
    data,
    store,
    setActor: (id) => {
      actor = id;
    },
    advance: (ms) => {
      clock += ms;
    },
    now: () => clock,
    hooks,
  };
};

const ADMIN_PASSWORD = "yonetici-1";

/** A file whose first user is the administrator AYSE (password) and ALI a technician (PIN). */
const openWithUsers = (
  options: Partial<AccessStoreOptions> = {}
): Opened & { adminId: string; techId: string } => {
  const opened = openStore(options);
  const admin = opened.store.users.save({
    name: "Ayşe Yılmaz",
    code: "AYSE",
    roleId: builtinRoleId("admin"),
    secretKind: "password",
    secret: ADMIN_PASSWORD,
  });
  const tech = opened.store.users.save({
    name: "Ali Demir",
    code: "ALI",
    roleId: builtinRoleId("technician"),
    secretKind: "pin",
    secret: "1234",
  });
  return { ...opened, adminId: admin.id, techId: tech.id };
};

export {
  ADMIN_PASSWORD,
  DIMENSIONS,
  FAST_HASHER,
  openStore,
  openWithUsers,
  PERMISSIONS,
  recordId,
};
