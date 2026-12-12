import { ACCESS_TEXTS } from "../texts/access.texts";

/**
 * One permission as a package declares it: a key the code checks (`products.manage`,
 * `documents.approve.purchase-order`), the label the role editor and a refusal show, and the
 * group the role editor lists it under.
 */
type PermissionSpec = {
  /** Lower-case words joined by `.` or `-`: `service.workorder.write`, `access.period-lock.write`. */
  key: string;
  /** The permission in the user's words ("İş emri yazma"). */
  label: string;
  /** The role editor's group ("İş emirleri"); permissions without one form the group "". */
  group?: string;
};

/** A checked, frozen set of permissions in screen order (`definePermissions`). */
type PermissionRegistry = {
  /** Every key, in the order they were declared. */
  readonly keys: readonly string[];
  /** Whether `key` is declared. */
  has: (key: string) => boolean;
  /** The declaration of `key`; throws `TypeError` for one never declared. */
  get: (key: string) => Readonly<PermissionSpec>;
  /** The label of `key`, or the key itself when it is not declared. */
  label: (key: string) => string;
  /** Every declaration, in order. */
  list: () => readonly Readonly<PermissionSpec>[];
  /** The groups in the order they first appear, each with its keys in order. */
  groups: () => readonly {
    group: string;
    permissions: readonly string[];
  }[];
  /** The declared ones among `keys`, each once, in the registry's order. */
  order: (keys: Iterable<string>) => string[];
};

const KEY_PATTERN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
const MAX_KEY_LENGTH = 120;

/** Whether `value` has the form of a permission key. */
const isPermissionKey = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length <= MAX_KEY_LENGTH &&
  KEY_PATTERN.test(value);

const build = (
  specs: readonly Readonly<PermissionSpec>[],
  caller: string
): PermissionRegistry => {
  const byKey = new Map<string, Readonly<PermissionSpec>>();
  for (const spec of specs) {
    if (typeof spec !== "object" || spec === null)
      throw new TypeError(`${caller}: each permission is an object`);
    if (!isPermissionKey(spec.key))
      throw new TypeError(
        `${caller}: a key is lower-case words joined by "." or "-" (at most ${String(MAX_KEY_LENGTH)} characters), received ${JSON.stringify(spec.key)}`
      );
    if (byKey.has(spec.key))
      throw new TypeError(`${caller}: ${spec.key} is declared twice`);
    if (typeof spec.label !== "string" || spec.label.trim() === "")
      throw new TypeError(`${caller}: ${spec.key} needs a label`);
    if (spec.group !== undefined && typeof spec.group !== "string")
      throw new TypeError(`${caller}: the group of ${spec.key} is a string`);
    byKey.set(
      spec.key,
      Object.freeze({
        key: spec.key,
        label: spec.label,
        ...(spec.group === undefined ? {} : { group: spec.group }),
      })
    );
  }
  const list = Object.freeze([...byKey.values()]);
  const keys = Object.freeze([...byKey.keys()]);
  const position = new Map(keys.map((key, index) => [key, index]));
  const groups = Object.freeze(
    [
      ...list
        .reduce((found, spec) => {
          const group = spec.group ?? "";
          found.set(group, [...(found.get(group) ?? []), spec.key]);
          return found;
        }, new Map<string, string[]>())
        .entries(),
    ].map(([group, permissions]) =>
      Object.freeze({ group, permissions: Object.freeze(permissions) })
    )
  );
  return Object.freeze({
    keys,
    has: (key: string) => byKey.has(key),
    get: (key: string) => {
      const spec = byKey.get(key);
      if (spec === undefined)
        throw new TypeError(
          `PermissionRegistry: no permission ${JSON.stringify(key)}`
        );
      return spec;
    },
    label: (key: string) => byKey.get(key)?.label ?? key,
    list: () => list,
    groups: () => groups,
    order: (wanted: Iterable<string>) =>
      [...new Set(wanted)]
        .filter((key) => position.has(key))
        .sort(
          (left, right) =>
            (position.get(left) as number) - (position.get(right) as number)
        ),
  });
};

/**
 * Checks and freezes a package's permissions (a key twice, a key out of form or a missing
 * label throws `TypeError`). An engine merges its packages' registries with
 * `mergePermissions` and hands the result to the store, the channel rules and the verdict.
 */
const definePermissions = (
  specs: readonly PermissionSpec[]
): PermissionRegistry => {
  if (!Array.isArray(specs))
    throw new TypeError("definePermissions: expected a list of permissions");
  return build(specs, "definePermissions");
};

/** One registry of several, in the order given; a key declared in two throws `TypeError`. */
const mergePermissions = (
  ...registries: readonly PermissionRegistry[]
): PermissionRegistry =>
  build(
    registries.flatMap((registry) => registry.list()),
    "mergePermissions"
  );

// The package's keys follow ORTAK §10: `<short name>.<module>.<action>`, reading `…read` and
// writing `…write`.

/** The permission to manage users, roles, their scopes and the recovery key. */
const USERS_PERMISSION = "access.users.write";
/** The permission to read the audit trail (data's journal) on the audit screen. */
const AUDIT_PERMISSION = "access.audit.read";
/** The permission to lock a period and to lift its lock. */
const PERIOD_LOCK_PERMISSION = "access.period-lock.write";

/** The package's own permissions, for an engine to merge with its packages' ones. */
const ACCESS_PERMISSIONS: PermissionRegistry =
  /* @__PURE__ */ definePermissions([
    {
      key: USERS_PERMISSION,
      label: ACCESS_TEXTS.permissions.users,
      group: ACCESS_TEXTS.permissions.group,
    },
    {
      key: AUDIT_PERMISSION,
      label: ACCESS_TEXTS.permissions.audit,
      group: ACCESS_TEXTS.permissions.group,
    },
    {
      key: PERIOD_LOCK_PERMISSION,
      label: ACCESS_TEXTS.permissions.periodLock,
      group: ACCESS_TEXTS.permissions.group,
    },
  ]);

export type { PermissionRegistry, PermissionSpec };
export {
  ACCESS_PERMISSIONS,
  AUDIT_PERMISSION,
  definePermissions,
  isPermissionKey,
  mergePermissions,
  PERIOD_LOCK_PERMISSION,
  USERS_PERMISSION,
};
