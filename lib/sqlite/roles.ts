import type { Role, RoleInput } from "@handijitcom/access";
import { uniqueKey } from "@handijitcom/data";
import { compareTr } from "@handijitcom/tr";

import type { RoleRow, StoreContext } from "./context";
import { ADMIN_ROLE_KEY } from "./context";
import { builtinRoleId, grantId } from "./ids";
import type { RolesApi } from "./store-types";

const MAX_NAME = 80;

/** The roles part of the store, and the helpers the users part shares. */
type RolesPart = RolesApi & {
  /** A role row, live or not. */
  row: (id: string) => RoleRow | undefined;
  /** The permissions a role row holds now: none for a removed role. */
  permissionsOf: (role: RoleRow) => string[];
  /** Whether the role row is the live administrator role. */
  isAdmin: (role: RoleRow | undefined) => boolean;
  /** The dimensions a role row limits its users in: none for the administrator. */
  limitedOf: (role: RoleRow) => string[];
};

/**
 * The dimension keys of a stored JSON array (the column's CHECK keeps it an array); an item that
 * is not text is skipped.
 */
const storedDimensions = (json: string): string[] =>
  (JSON.parse(json) as unknown[]).filter(
    (item): item is string => typeof item === "string"
  );

const createRoles = (ctx: StoreContext): RolesPart => {
  const { stores, permissions, texts, dimensions } = ctx;

  const row = (id: string): RoleRow | undefined =>
    stores.role.get(id, { deleted: true });

  const liveRow = (id: unknown): RoleRow | undefined => {
    if (typeof id !== "string") return undefined;
    const found = row(id);
    return found?.deleted_at === null ? found : undefined;
  };

  const isAdmin = (role: RoleRow | undefined): boolean =>
    role !== undefined &&
    role.deleted_at === null &&
    role.all_permissions === 1;

  const grants = (roleId: string): string[] =>
    ctx
      .all<{
        permission: string;
      }>(
        "SELECT permission FROM access_role_grant WHERE role_id = ? AND deleted_at IS NULL",
        roleId
      )
      .map((grant) => grant.permission);

  const permissionsOf = (role: RoleRow): string[] => {
    if (role.deleted_at !== null) return [];
    if (role.all_permissions === 1) return [...permissions.keys];
    // Only the permissions this version knows, in the registry's order.
    return permissions.order(grants(role.id));
  };

  const limitedOf = (role: RoleRow): string[] =>
    role.all_permissions === 1 ? [] : storedDimensions(role.limited_dimensions);

  const userCount = (roleId: string): number =>
    (
      ctx.get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM access_user WHERE role_id = ? AND deleted_at IS NULL",
        roleId
      ) as { n: number }
    ).n;

  const toRole = (role: RoleRow): Role => ({
    id: role.id,
    version: role.version,
    builtin: role.builtin,
    name: role.name,
    description: role.description,
    isAdmin: role.all_permissions === 1,
    permissions: permissionsOf(role),
    limitedDimensions: limitedOf(role),
    userCount: userCount(role.id),
    createdAt: role.created_at,
    updatedAt: role.updated_at,
  });

  // The administrator first, the program's built-in roles in the order it gives them, then the
  // users' roles in Turkish alphabetical order.
  const builtinOrder = new Map<string, number>([
    [ADMIN_ROLE_KEY, 0],
    ...ctx.builtins.map((spec, index): [string, number] => [
      spec.key,
      index + 1,
    ]),
  ]);
  const rank = (role: RoleRow): number =>
    role.builtin === null
      ? Number.MAX_SAFE_INTEGER
      : (builtinOrder.get(role.builtin) ?? builtinOrder.size);

  const list = (): Role[] =>
    stores.role
      .list()
      .sort(
        (left, right) =>
          rank(left) - rank(right) || compareTr(left.name, right.name)
      )
      .map(toRole);

  /**
   * Makes the role's live grants of the permissions this version knows exactly `wanted`:
   * removes, restores and adds rows. A grant of a permission the registry does not know (a
   * newer version's) is left as it is, so saving a role here never takes it away there.
   */
  const setGrants = (roleId: string, wanted: readonly string[]): void => {
    const keep = new Set(wanted);
    for (const grant of stores.roleGrant.list({
      where: "role_id = ?",
      params: [roleId],
    }))
      if (
        permissions.has(grant.permission as string) &&
        !keep.has(grant.permission as string)
      )
        stores.roleGrant.remove(grant.id as string, grant.version as number);
    const live = new Set(grants(roleId));
    for (const permission of keep) {
      if (live.has(permission)) continue;
      const id = grantId(roleId, permission);
      const removed = stores.roleGrant.get(id, { deleted: true });
      if (removed === undefined)
        stores.roleGrant.insert({ id, role_id: roleId, permission });
      else stores.roleGrant.restore(id, removed.version as number);
    }
  };

  const nameTaken = (key: string, except: string | null): boolean =>
    ctx.get(
      "SELECT 1 AS taken FROM access_role WHERE name_key = ? AND deleted_at IS NULL AND id IS NOT ?",
      key,
      except
    ) !== undefined;

  const checkedPermissions = (wanted: unknown): string[] => {
    if (!Array.isArray(wanted))
      throw new TypeError("roles.save: permissions is a list of keys");
    for (const permission of wanted)
      if (typeof permission !== "string" || !permissions.has(permission))
        ctx.fail("INVALID", texts.roles.unknownPermission, {
          field: "permissions",
          values: { permission: String(permission) },
        });
    return permissions.order(wanted as string[]);
  };

  /**
   * The dimensions a saved role limits: `wanted` in the registry's order, keeping the stored ones
   * this version does not know (a newer version's), as grants do. Undefined keeps what is stored.
   */
  const checkedDimensions = (
    wanted: unknown,
    existing: RoleRow | undefined
  ): string[] => {
    const stored = existing === undefined ? [] : limitedOf(existing);
    if (wanted === undefined) return stored;
    if (!Array.isArray(wanted))
      throw new TypeError("roles.save: limitedDimensions is a list of keys");
    for (const dimension of wanted)
      if (typeof dimension !== "string" || !dimensions.has(dimension))
        ctx.fail("INVALID", texts.roles.unknownDimension, {
          field: "limitedDimensions",
          values: { dimension: String(dimension) },
        });
    const keep = new Set(wanted as string[]);
    return [
      ...dimensions.keys.filter((key) => keep.has(key)),
      ...stored.filter((key) => !dimensions.has(key)),
    ];
  };

  const save = (input: RoleInput): Role =>
    ctx.transaction(() => {
      const id = input.id ?? null;
      const existing = id === null ? undefined : liveRow(id);
      if (id !== null && existing === undefined)
        ctx.fail("NOT_FOUND", texts.roles.notFound);
      if (existing !== undefined && existing.all_permissions === 1)
        ctx.fail("CONFLICT", texts.roles.adminLocked, { reason: "admin_role" });
      const name = typeof input.name === "string" ? input.name.trim() : "";
      if (name === "" || [...name].length > MAX_NAME)
        ctx.fail("INVALID", texts.roles.name, { field: "name" });
      const description =
        typeof input.description === "string" ? input.description.trim() : "";
      const wanted = checkedPermissions(input.permissions);
      const limited = checkedDimensions(input.limitedDimensions, existing);
      const nameKey = uniqueKey(name);
      if (nameTaken(nameKey, id))
        ctx.fail("INVALID", texts.roles.nameTaken, { field: "name" });
      let saved: RoleRow;
      if (existing === undefined) {
        saved = stores.role.insert({
          builtin: null,
          name,
          name_key: nameKey,
          description,
          all_permissions: 0,
          limited_dimensions: limited,
        });
      } else {
        if (!Number.isSafeInteger(input.version))
          throw new TypeError(
            "roles.save: version is the role's version the editor read"
          );
        saved = stores.role.update(existing.id, input.version as number, {
          name,
          name_key: nameKey,
          description,
          limited_dimensions: limited,
        });
      }
      setGrants(saved.id, wanted);
      return toRole(saved);
    });

  const remove = (id: string, version: number): void =>
    ctx.transaction(() => {
      const role = liveRow(id);
      if (role === undefined)
        return ctx.fail("NOT_FOUND", texts.roles.notFound);
      if (role.builtin !== null)
        ctx.fail("CONFLICT", texts.roles.builtinRemove, {
          reason: "builtin_role",
        });
      const count = userCount(role.id);
      if (count > 0)
        ctx.fail("CONFLICT", texts.roles.inUse, {
          values: { count },
          reason: "in_use",
        });
      setGrants(role.id, []);
      stores.role.remove(role.id, version);
    });

  /** A name for a built-in role that no live role has: its own, else with a number. */
  const freeName = (name: string): string => {
    let candidate = name;
    for (let number = 2; nameTaken(uniqueKey(candidate), null); number += 1)
      candidate = `${name} (${String(number)})`;
    return candidate;
  };

  const ensureBuiltins = (): { added: number } =>
    ctx.transaction(() => {
      let added = 0;
      const specs = [
        {
          key: ADMIN_ROLE_KEY,
          name: texts.admin.name,
          description: texts.admin.description,
          permissions: [] as readonly string[],
          limitedDimensions: [] as readonly string[],
          all: true,
        },
        ...ctx.builtins.map((spec) => ({ ...spec, all: false })),
      ];
      for (const spec of specs) {
        const id = builtinRoleId(spec.key);
        const existing = row(id);
        if (existing === undefined) {
          const name = freeName(spec.name);
          stores.role.insert({
            id,
            builtin: spec.key,
            name,
            name_key: uniqueKey(name),
            description: spec.description,
            all_permissions: spec.all ? 1 : 0,
            limited_dimensions: [...spec.limitedDimensions],
          });
          if (!spec.all) setGrants(id, permissions.order(spec.permissions));
          added += 1;
        } else if (existing.deleted_at !== null) {
          stores.role.restore(id, existing.version);
        }
      }
      return { added };
    });

  return {
    list,
    get: (id: string) => {
      const role = liveRow(id);
      return role === undefined ? undefined : toRole(role);
    },
    save,
    remove,
    ensureBuiltins,
    row,
    permissionsOf,
    isAdmin,
    limitedOf,
  };
};

export type { RolesPart };
export { createRoles };
