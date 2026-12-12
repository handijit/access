import { fillText, mergeTexts } from "@handijitcom/app-kit";
import {
  ACCESS_TEXTS,
  AccessError,
  defineScopeDimensions,
  isPermissionKey,
  resolveSecretPolicy,
  resolveThrottle,
} from "@handijitcom/access";
import type {
  AccessConflictReason,
  AccessTextOverrides,
  AccessTexts,
  CredentialRefusal,
  CredentialRefusalCode,
  CredentialRefusalReason,
  PermissionRegistry,
  ScopeRegistry,
  SecretPolicy,
  ThrottlePolicy,
} from "@handijitcom/access";
import { createSecretHasher } from "@handijitcom/access/node";
import type { SecretHasher } from "@handijitcom/access/node";
import type { JsonValue, Row } from "@handijitcom/data";
import { createStore } from "@handijitcom/data/sqlite";
import type {
  DataContext,
  SqlStatement,
  SqlValue,
  Store,
  Transaction,
} from "@handijitcom/data/sqlite";

import { ACCESS_TABLES } from "./tables";

/** A role the program brings with it besides the administrator (`technician`, `warehouse`). */
type BuiltinRoleSpec = {
  /** Lower-case letters, digits, `_` and `-`; not `admin`. */
  key: string;
  name: string;
  description?: string;
  /** Its permissions when it is first made; the users may change them afterwards. */
  permissions: readonly string[];
  /**
   * The scope dimensions its users reach only their own records of (a technician's own work
   * orders), when it is first made; each must be in the store's `dimensions`.
   */
  limitedDimensions?: readonly string[];
};

/** Options of `createAccessStore`. */
type AccessStoreOptions = {
  /** Every permission of the program (the engine merges its packages' registries). */
  permissions: PermissionRegistry;
  /** The program's ready roles besides the administrator, made by `roles.ensureBuiltins`. */
  roles?: readonly BuiltinRoleSpec[];
  /** The scope dimensions users can be limited in. Default none. */
  dimensions?: ScopeRegistry;
  /** The rules of a new PIN or password. */
  policy?: Partial<SecretPolicy>;
  /** How wrong tries slow the next one down. */
  throttle?: Partial<ThrottlePolicy>;
  /** The PIN and password hasher; default `createSecretHasher()`. */
  hasher?: SecretHasher;
  /** Replaces any of the package's sentences. */
  texts?: AccessTextOverrides;
  /**
   * How long the administrator password's confirmation holds (`adminPassword.verify`), 1 to 60
   * minutes. Default 5.
   */
  confirmMinutes?: number;
};

/** A stored role. */
type RoleRow = {
  id: string;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  builtin: string | null;
  name: string;
  name_key: string;
  description: string;
  all_permissions: number;
  /** A JSON array of dimension keys. */
  limited_dimensions: string;
};

/** A stored user. */
type UserRow = {
  id: string;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  name: string;
  code: string;
  code_key: string;
  role_id: string;
  secret_kind: "pin" | "password";
  status: "active" | "passive";
  secret_hash: string | null;
  failed_attempts: number;
  locked_until: string | null;
  last_sign_in_at: string | null;
  recovery_key_hash: string | null;
};

/** A stored scope unit. */
type UnitRow = {
  id: string;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  kind: string;
  name: string;
  name_key: string;
  status: "active" | "passive";
};

/** The record stores of the module's synced tables. */
type AccessStores = {
  role: Store<RoleRow>;
  roleGrant: Store;
  user: Store<UserRow>;
  unit: Store<UnitRow>;
  scopeAssignment: Store;
  periodLock: Store;
};

/** What every part of the store shares. */
type StoreContext = {
  data: DataContext;
  get: <T>(sql: string, ...params: SqlValue[]) => T | undefined;
  all: <T>(sql: string, ...params: SqlValue[]) => T[];
  run: (sql: string, ...params: SqlValue[]) => number;
  transaction: Transaction;
  /** The file's clock as epoch milliseconds (each reading after the last one). */
  nowMs: () => number;
  stores: AccessStores;
  permissions: PermissionRegistry;
  builtins: readonly Required<BuiltinRoleSpec>[];
  dimensions: ScopeRegistry;
  policy: Readonly<SecretPolicy>;
  throttle: Readonly<ThrottlePolicy>;
  hasher: SecretHasher;
  texts: AccessTexts;
  /** Minutes an administrator password's confirmation holds. */
  confirmMinutes: number;
  /**
   * Appends an audit event to data's journal, naming `actor` as who did it; on `access_user`
   * unless `table` names another of the module's tables.
   */
  event: (
    type: string,
    rowId: string,
    actor: string | null,
    facts?: Readonly<Record<string, JsonValue>>,
    table?: string
  ) => void;
  /** A refused credential with its sentence (placeholders filled from `values`). */
  refuse: (
    kind: RefusalKind,
    template: string,
    values?: Readonly<Record<string, string | number>>,
    extra?: { retryAfterSeconds?: number; attemptsLeft?: number }
  ) => CredentialRefusal;
  /** Throws an `AccessError` (`INVALID` with one field, or the code given with its reason). */
  fail: (
    code: AccessError["code"],
    template: string,
    options?: {
      field?: string;
      values?: Readonly<Record<string, string | number>>;
      reason?: AccessConflictReason;
    }
  ) => never;
};

/** The store's refusals of a credential, each with its shared code and reason (ORTAK §10). */
type RefusalKind =
  | "NOT_FOUND"
  | "PASSIVE"
  | "NO_SECRET"
  | "USERS_OFF"
  | "WRONG_SECRET"
  | "WRONG_KEY"
  | "INVALID"
  | "THROTTLED"
  | "FORBIDDEN"
  | "CONFLICT"
  | "NO_KEY";

const REFUSALS: Readonly<
  Record<RefusalKind, [CredentialRefusalCode, CredentialRefusalReason | null]>
> = {
  NOT_FOUND: ["NOT_FOUND", null],
  PASSIVE: ["WRONG_STATUS", "passive"],
  NO_SECRET: ["WRONG_STATUS", "no_secret"],
  USERS_OFF: ["WRONG_STATUS", "users_off"],
  WRONG_SECRET: ["INVALID", "wrong_secret"],
  WRONG_KEY: ["INVALID", "wrong_key"],
  INVALID: ["INVALID", null],
  THROTTLED: ["BLOCKED", "too_many_attempts"],
  FORBIDDEN: ["FORBIDDEN", null],
  CONFLICT: ["CONFLICT", "secret_set"],
  NO_KEY: ["NOT_FOUND", "no_key"],
};

const BUILTIN_KEY = /^[a-z][a-z0-9_-]{0,39}$/;

/** The key of the administrator role, which holds every permission, present and future. */
const ADMIN_ROLE_KEY = "admin";

const checkBuiltins = (
  roles: readonly BuiltinRoleSpec[],
  permissions: PermissionRegistry,
  dimensions: ScopeRegistry
): readonly Required<BuiltinRoleSpec>[] => {
  if (!Array.isArray(roles))
    throw new TypeError("createAccessStore: roles is a list");
  const seen = new Set<string>();
  return Object.freeze(
    roles.map((role) => {
      if (
        typeof role !== "object" ||
        role === null ||
        typeof role.key !== "string" ||
        !BUILTIN_KEY.test(role.key)
      )
        throw new TypeError(
          `createAccessStore: a built-in role's key is lower-case letters, digits, _ and - (at most 40), received ${JSON.stringify((role as { key?: unknown } | null)?.key)}`
        );
      if (role.key === ADMIN_ROLE_KEY || seen.has(role.key))
        throw new TypeError(
          `createAccessStore: the built-in role key ${role.key} is ${role.key === ADMIN_ROLE_KEY ? "the administrator's" : "given twice"}`
        );
      seen.add(role.key);
      if (typeof role.name !== "string" || role.name.trim() === "")
        throw new TypeError(
          `createAccessStore: the built-in role ${role.key} needs a name`
        );
      if (!Array.isArray(role.permissions))
        throw new TypeError(
          `createAccessStore: the built-in role ${role.key} lists its permissions`
        );
      for (const permission of role.permissions)
        if (!isPermissionKey(permission) || !permissions.has(permission))
          throw new TypeError(
            `createAccessStore: the built-in role ${role.key} names ${JSON.stringify(permission)}, which the permission registry does not declare`
          );
      const limited = role.limitedDimensions ?? [];
      if (
        !Array.isArray(limited) ||
        !limited.every(
          (dimension) =>
            typeof dimension === "string" && dimensions.has(dimension)
        )
      )
        throw new TypeError(
          `createAccessStore: the built-in role ${role.key} limits a dimension the store's dimensions do not declare`
        );
      return Object.freeze({
        key: role.key,
        name: role.name.trim(),
        description: role.description ?? "",
        permissions: Object.freeze([...role.permissions]),
        limitedDimensions: Object.freeze([...new Set(limited)]),
      });
    })
  );
};

const NO_DIMENSIONS: ScopeRegistry = /* @__PURE__ */ defineScopeDimensions([]);

const createContext = (
  data: DataContext,
  options: AccessStoreOptions
): StoreContext => {
  if (typeof options !== "object" || options === null)
    throw new TypeError("createAccessStore: options are required");
  const { permissions } = options;
  if (
    typeof permissions !== "object" ||
    permissions === null ||
    typeof permissions.has !== "function"
  )
    throw new TypeError(
      "createAccessStore: permissions is the program's permission registry (definePermissions)"
    );
  // Prepared once per SQL text: the store's statements are a fixed set.
  const statements = new Map<string, SqlStatement>();
  const prepare = (sql: string): SqlStatement => {
    let statement = statements.get(sql);
    if (statement === undefined) {
      statement = data.db.prepare(sql);
      statements.set(sql, statement);
    }
    return statement;
  };
  const texts = mergeTexts(ACCESS_TEXTS, options.texts);
  const dimensions = options.dimensions ?? NO_DIMENSIONS;
  const confirmMinutes = options.confirmMinutes ?? 5;
  if (
    !Number.isSafeInteger(confirmMinutes) ||
    confirmMinutes < 1 ||
    confirmMinutes > 60
  )
    throw new TypeError(
      "createAccessStore: confirmMinutes is a whole number from 1 to 60"
    );
  return {
    data,
    get: <T>(sql: string, ...params: SqlValue[]) =>
      prepare(sql).get(...params) as T | undefined,
    all: <T>(sql: string, ...params: SqlValue[]) =>
      prepare(sql).all(...params) as T[],
    run: (sql, ...params) => Number(prepare(sql).run(...params).changes),
    transaction: data.transaction,
    nowMs: () => Date.parse(data.now()),
    stores: {
      role: createStore<RoleRow>(data, ACCESS_TABLES.role),
      roleGrant: createStore<Row>(data, ACCESS_TABLES.roleGrant),
      user: createStore<UserRow>(data, ACCESS_TABLES.user),
      unit: createStore<UnitRow>(data, ACCESS_TABLES.unit),
      scopeAssignment: createStore<Row>(data, ACCESS_TABLES.scopeAssignment),
      periodLock: createStore<Row>(data, ACCESS_TABLES.periodLock),
    },
    permissions,
    builtins: checkBuiltins(options.roles ?? [], permissions, dimensions),
    dimensions,
    policy: resolveSecretPolicy(options.policy),
    throttle: resolveThrottle(options.throttle),
    hasher: options.hasher ?? createSecretHasher(),
    texts,
    confirmMinutes,
    event: (
      type,
      rowId,
      actor,
      facts = {},
      table = ACCESS_TABLES.user.name
    ) => {
      data.journal.append({
        table,
        rowId,
        op: "event",
        version: null,
        changes: { event: type, ...facts },
        actorUserId: actor,
      });
    },
    refuse: (kind, template, values = {}, extra = {}) => ({
      ok: false,
      code: REFUSALS[kind][0],
      reason: REFUSALS[kind][1],
      message: fillText(template, values),
      retryAfterSeconds: extra.retryAfterSeconds ?? null,
      attemptsLeft: extra.attemptsLeft ?? null,
    }),
    fail: (code, template, { field, values = {}, reason } = {}) => {
      const message = fillText(template, values);
      throw new AccessError(message, code, {
        ...(field === undefined ? {} : { fields: [{ field, message }] }),
        ...(reason === undefined ? {} : { details: { reason } }),
      });
    },
  };
};

export type {
  AccessStoreOptions,
  BuiltinRoleSpec,
  RefusalKind,
  RoleRow,
  StoreContext,
  UnitRow,
  UserRow,
};
export { ADMIN_ROLE_KEY, createContext };
