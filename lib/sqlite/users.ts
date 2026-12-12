import {
  AccessError,
  checkSecret,
  isSecretKind,
  isUserCode,
} from "@handijitcom/access";
import type {
  ScopeAssignmentInput,
  SessionUser,
  User,
  UserInput,
  UserTile,
} from "@handijitcom/access";
import { isId, uniqueKey } from "@handijitcom/data";
import { compareTr } from "@handijitcom/tr";

import type { StoreContext, UserRow } from "./context";
import { scopeAssignmentId } from "./ids";
import type { RolesPart } from "./roles";
import type { UnitsPart } from "./units";
import type { UsersApi } from "./store-types";

const MAX_NAME = 80;
const STATUSES: ReadonlySet<string> = new Set(["active", "passive"]);

/** The users part of the store, and the helpers the credentials part shares. */
type UsersPart = UsersApi & {
  /** A live user row by id. */
  liveRow: (id: unknown) => UserRow | undefined;
  /** A live user row by code (folded, as the unique index holds it). */
  rowByCode: (code: unknown) => UserRow | undefined;
  /** Whether the user's role is the live administrator role. */
  isAdminRow: (user: UserRow) => boolean;
  /** The user as a session holds it. */
  sessionUser: (user: UserRow) => SessionUser;
  /** The active users as the lock screen lists them. */
  tiles: () => UserTile[];
  /** Sets the user's secret on this computer and clears their throttle (local columns). */
  writeSecret: (userId: string, secret: string) => void;
};

const createUsers = (
  ctx: StoreContext,
  roles: RolesPart,
  units: UnitsPart
): UsersPart => {
  const { stores, texts, dimensions } = ctx;

  const liveRow = (id: unknown): UserRow | undefined =>
    typeof id === "string" ? stores.user.get(id) : undefined;

  const rowByCode = (code: unknown): UserRow | undefined => {
    if (typeof code !== "string" || code.trim() === "") return undefined;
    return ctx.get<UserRow>(
      "SELECT * FROM access_user WHERE code_key = ? AND deleted_at IS NULL",
      uniqueKey(code)
    );
  };

  const isAdminRow = (user: UserRow): boolean =>
    roles.isAdmin(roles.row(user.role_id));

  const scopesOf = (userId: string): Record<string, string[]> => {
    const scopes: Record<string, string[]> = {};
    for (const { dimension, value_id: valueId } of ctx.all<{
      dimension: string;
      value_id: string;
    }>(
      "SELECT dimension, value_id FROM access_scope_assignment WHERE user_id = ? AND deleted_at IS NULL ORDER BY dimension, value_id",
      userId
    ))
      (scopes[dimension] ??= []).push(valueId);
    return scopes;
  };

  const tileOf = (user: UserRow, roleName: string): UserTile => ({
    id: user.id,
    name: user.name,
    code: user.code,
    roleName,
    secretKind: user.secret_kind,
    hasSecret: user.secret_hash !== null,
  });

  const roleName = (user: UserRow): string =>
    roles.row(user.role_id)?.name ?? "";

  const sessionUser = (user: UserRow): SessionUser => {
    const role = roles.row(user.role_id);
    return {
      ...tileOf(user, role?.name ?? ""),
      roleId: user.role_id,
      isAdmin: roles.isAdmin(role),
      permissions: role === undefined ? [] : roles.permissionsOf(role),
      scopes: scopesOf(user.id),
      // A removed role limits like the role it was: its users reach no more than before.
      limitedDimensions: role === undefined ? [] : roles.limitedOf(role),
      hasRecoveryKey: user.recovery_key_hash !== null,
    };
  };

  const byName = (left: UserRow, right: UserRow): number =>
    compareTr(left.name, right.name);

  /** The user as the users screen shows it; `at` is now, read once for a whole list. */
  const toUser = (user: UserRow, at: number): User => {
    const lockedUntil =
      user.locked_until !== null && Date.parse(user.locked_until) > at
        ? user.locked_until
        : null;
    return {
      id: user.id,
      version: user.version,
      name: user.name,
      code: user.code,
      roleId: user.role_id,
      roleName: roleName(user),
      isAdmin: isAdminRow(user),
      secretKind: user.secret_kind,
      status: user.status,
      hasSecret: user.secret_hash !== null,
      lastSignInAt: user.last_sign_in_at,
      lockedUntil,
      hasRecoveryKey: user.recovery_key_hash !== null,
      scopes: scopesOf(user.id),
      createdAt: user.created_at,
      updatedAt: user.updated_at,
    };
  };

  const list = (): User[] => {
    const at = ctx.nowMs();
    const rows = stores.user.list();
    return [
      ...rows.filter((user) => user.status === "active").sort(byName),
      ...rows.filter((user) => user.status !== "active").sort(byName),
    ].map((user) => toUser(user, at));
  };

  const isEnabled = (): boolean =>
    ctx.get(
      "SELECT 1 AS active FROM access_user WHERE status = 'active' AND deleted_at IS NULL LIMIT 1"
    ) !== undefined;

  const activeAdminsExcept = (id: string | null): number =>
    stores.user
      .list({ where: "status = 'active' AND id IS NOT ?", params: [id] })
      .filter(isAdminRow).length;

  const writeSecret = (userId: string, secret: string): void => {
    ctx.run(
      "UPDATE access_user SET secret_hash = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?",
      ctx.hasher.hash(secret),
      userId
    );
  };

  const save = (input: UserInput): User =>
    ctx.transaction(() => {
      const id = input.id ?? null;
      const existing = id === null ? undefined : liveRow(id);
      if (id !== null && existing === undefined)
        ctx.fail("NOT_FOUND", texts.users.notFound);
      const name = typeof input.name === "string" ? input.name.trim() : "";
      if (name === "" || [...name].length > MAX_NAME)
        ctx.fail("INVALID", texts.users.name, { field: "name" });
      if (!isUserCode(input.code))
        ctx.fail("INVALID", texts.users.code, { field: "code" });
      const codeKey = uniqueKey(input.code);
      const clash = ctx.get<{ name: string }>(
        "SELECT name FROM access_user WHERE code_key = ? AND deleted_at IS NULL AND id IS NOT ?",
        codeKey,
        id
      );
      if (clash !== undefined)
        ctx.fail("INVALID", texts.users.codeTaken, {
          field: "code",
          values: { name: clash.name },
        });
      const role = roles.row(input.roleId);
      if (role === undefined || role.deleted_at !== null)
        return ctx.fail("INVALID", texts.users.role, { field: "roleId" });
      if (!isSecretKind(input.secretKind))
        throw new TypeError('users.save: secretKind is "pin" or "password"');
      const status = input.status ?? "active";
      if (!STATUSES.has(status))
        throw new TypeError('users.save: status is "active" or "passive"');
      const secret = input.secret ?? null;
      const kindChanged =
        existing !== undefined && existing.secret_kind !== input.secretKind;
      if (secret === null && (existing === undefined || kindChanged))
        ctx.fail(
          "INVALID",
          input.secretKind === "pin"
            ? texts.secret.requiredPin
            : texts.secret.requiredPassword,
          { field: "secret" }
        );
      if (secret !== null) {
        const problem = checkSecret(input.secretKind, secret, {
          policy: ctx.policy,
          texts,
        });
        if (problem !== null) ctx.fail("INVALID", problem, { field: "secret" });
      }

      // Users come on with this save: the very first user, or one made active again after the
      // users were turned off. Either way an administrator with a password typed now.
      const enabled = isEnabled();
      const isFirst = !enabled && status === "active";
      if (isFirst && existing !== undefined && secret === null)
        ctx.fail("INVALID", texts.users.reenable, { field: "secret" });
      const admin = roles.isAdmin(role);
      if (isFirst && (!admin || input.secretKind !== "password")) {
        throw new AccessError(texts.users.firstAdmin, "INVALID", {
          fields: [
            ...(admin
              ? []
              : [{ field: "roleId", message: texts.users.chooseAdmin }]),
            ...(input.secretKind === "password"
              ? []
              : [{ field: "secretKind", message: texts.users.choosePassword }]),
          ],
        });
      }
      if (existing === undefined && !enabled && status !== "active")
        ctx.fail("INVALID", texts.users.firstActive, { field: "status" });

      const wasActiveAdmin =
        existing !== undefined &&
        existing.status === "active" &&
        isAdminRow(existing);
      const staysActiveAdmin = admin && status === "active";
      if (
        wasActiveAdmin &&
        !staysActiveAdmin &&
        activeAdminsExcept(existing.id) === 0
      )
        ctx.fail("CONFLICT", texts.users.lastAdmin, { reason: "last_admin" });

      const values = {
        name,
        code: input.code,
        code_key: codeKey,
        role_id: role.id,
        secret_kind: input.secretKind,
        status,
      };
      let saved: UserRow;
      if (existing === undefined) {
        saved = stores.user.insert(values);
      } else {
        if (!Number.isSafeInteger(input.version))
          throw new TypeError(
            "users.save: version is the user's version the screen read"
          );
        saved = stores.user.update(
          existing.id,
          input.version as number,
          values
        );
      }
      if (secret !== null) {
        writeSecret(saved.id, secret);
        ctx.event(
          "access.secret_set",
          saved.id,
          isFirst ? saved.id : ctx.data.actor()
        );
      }
      return toUser(liveRow(saved.id) as UserRow, ctx.nowMs());
    });

  const remove = (id: string, version: number): void =>
    ctx.transaction(() => {
      const user = liveRow(id);
      if (user === undefined)
        return ctx.fail("NOT_FOUND", texts.users.notFound);
      if (ctx.data.actor() === user.id)
        ctx.fail("CONFLICT", texts.users.self, { reason: "self" });
      if (
        user.status === "active" &&
        isAdminRow(user) &&
        activeAdminsExcept(user.id) === 0
      )
        ctx.fail("CONFLICT", texts.users.lastAdminRemove, {
          reason: "last_admin",
        });
      for (const assignment of stores.scopeAssignment.list({
        where: "user_id = ?",
        params: [user.id],
      }))
        stores.scopeAssignment.remove(
          assignment.id as string,
          assignment.version as number
        );
      stores.user.remove(user.id, version);
      // What signs in stays on no computer for a removed user.
      ctx.run(
        "UPDATE access_user SET secret_hash = NULL, recovery_key_hash = NULL WHERE id = ?",
        user.id
      );
    });

  const setScopes = (
    userId: string,
    assignments: readonly ScopeAssignmentInput[]
  ): Record<string, string[]> =>
    ctx.transaction(() => {
      const user = liveRow(userId);
      if (user === undefined)
        return ctx.fail("NOT_FOUND", texts.users.notFound);
      if (!Array.isArray(assignments))
        throw new TypeError(
          "users.setScopes: assignments is a list of { dimension, valueId }"
        );
      const wanted = new Map<string, ScopeAssignmentInput>();
      for (const assignment of assignments) {
        if (!dimensions.has(assignment.dimension))
          ctx.fail("INVALID", texts.users.scopeDimension, {
            field: "scopes",
            values: { dimension: String(assignment.dimension) },
          });
        if (!isId(assignment.valueId))
          ctx.fail("INVALID", texts.users.scopeValue, { field: "scopes" });
        // A unit access keeps must exist (a removed one would limit the user to nothing).
        if (
          units.isUnitDimension(assignment.dimension) &&
          !units.isLiveUnit(assignment.dimension, assignment.valueId)
        )
          ctx.fail("INVALID", texts.users.scopeUnit, {
            field: "scopes",
            values: {
              dimension: dimensions
                .label(assignment.dimension)
                .toLocaleLowerCase("tr-TR"),
            },
          });
        wanted.set(
          scopeAssignmentId(user.id, assignment.dimension, assignment.valueId),
          {
            dimension: assignment.dimension,
            valueId: assignment.valueId,
          }
        );
      }
      for (const assignment of stores.scopeAssignment.list({
        where: "user_id = ?",
        params: [user.id],
      }))
        if (!wanted.has(assignment.id as string))
          stores.scopeAssignment.remove(
            assignment.id as string,
            assignment.version as number
          );
      for (const [id, assignment] of wanted) {
        const stored = stores.scopeAssignment.get(id, { deleted: true });
        if (stored === undefined)
          stores.scopeAssignment.insert({
            id,
            user_id: user.id,
            dimension: assignment.dimension,
            value_type: dimensions.get(assignment.dimension).valueType,
            value_id: assignment.valueId,
          });
        else if (stored.deleted_at !== null)
          stores.scopeAssignment.restore(id, stored.version as number);
      }
      return scopesOf(user.id);
    });

  const admins = () =>
    stores.user
      .list({ where: "status = 'active'" })
      .filter(isAdminRow)
      .sort(byName)
      .map((user) => ({
        id: user.id,
        name: user.name,
        code: user.code,
        hasRecoveryKey: user.recovery_key_hash !== null,
      }));

  const tiles = (): UserTile[] =>
    stores.user
      .list({ where: "status = 'active'" })
      .sort(byName)
      .map((user) => tileOf(user, roleName(user)));

  return {
    list,
    get: (id: string) => {
      const user = liveRow(id);
      return user === undefined ? undefined : toUser(user, ctx.nowMs());
    },
    save,
    remove,
    setScopes,
    admins,
    isEnabled,
    liveRow,
    rowByCode,
    isAdminRow,
    sessionUser,
    tiles,
    writeSecret,
  };
};

export type { UsersPart };
export { createUsers };
