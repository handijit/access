import { fixedId } from "@handijitcom/data/sqlite";

// The ids of the rows that are what they name (`@handijitcom/data`'s `fixedId`): a built-in
// role, a grant of a permission to a role, a user's scope assignment and a domain's period lock.
// Two computers making the same one make the same id, so a sync merges them instead of meeting
// two live rows of one unique index.

/** The id of the built-in role `key` (`admin`), the same in every file. */
const builtinRoleId = (key: string): string => fixedId("access.role", key);

/** The id of the grant of `permission` to the role `roleId`. */
const grantId = (roleId: string, permission: string): string =>
  fixedId("access.role_grant", `${roleId}|${permission}`);

/** The id of the user's assignment to the record `valueId` of `dimension`. */
const scopeAssignmentId = (
  userId: string,
  dimension: string,
  valueId: string
): string =>
  fixedId("access.scope_assignment", `${userId}|${dimension}|${valueId}`);

/** The id of the period lock of `domain`, the same in every file. */
const periodLockId = (domain: string): string =>
  fixedId("access.period_lock", domain);

export { builtinRoleId, grantId, periodLockId, scopeAssignmentId };
