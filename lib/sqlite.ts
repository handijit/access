// The SQLite entry: the tables, the migration, the store and the period lock hook on
// @handijitcom/data's contract layer (the data process).

export type {
  AuditEntry,
  AuditFilter,
  AuditPage,
  PeriodLockInput,
  PeriodLockRecord,
  Role,
  RoleInput,
  ScopeAssignmentInput,
  Unit,
  UnitInput,
  User,
  UserInput,
  UserStatus,
} from "@handijitcom/access";
export { createAccessStore } from "./sqlite/access-store";
export type { AccessStoreOptions, BuiltinRoleSpec } from "./sqlite/context";
export { ADMIN_ROLE_KEY } from "./sqlite/context";
export { builtinRoleId } from "./sqlite/ids";
export type { PeriodLockGuardOptions } from "./sqlite/period-guard";
export { createPeriodLockGuard } from "./sqlite/period-guard";
export type { MigrateAccessOptions } from "./sqlite/schema";
export {
  ACCESS_MODULE,
  ACCESS_SCHEMA_SQL,
  ACCESS_SCHEMA_VERSION,
  accessSchemaVersion,
  migrateAccessSchema,
} from "./sqlite/schema";
export type {
  AccessStore,
  AdminPasswordApi,
  AuditApi,
  OpeningApi,
  PeriodsApi,
  RecoveryApi,
  RolesApi,
  UnitsApi,
  UsersApi,
} from "./sqlite/store-types";
export { ACCESS_TABLES } from "./sqlite/tables";
