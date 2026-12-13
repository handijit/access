import { describe, expect, test } from "vitest";

import * as index from "../lib/index";
import * as node from "../lib/node";
import * as react from "../lib/react";
import * as sqlite from "../lib/sqlite";

const INDEX = [
  "ACCESS_PERMISSIONS",
  "ACCESS_TEXTS",
  "ACCESS_UNIT_TYPE",
  "ALL_DOMAINS",
  "AUDIT_PERMISSION",
  "AccessError",
  "DEFAULT_SECRET_POLICY",
  "DEFAULT_THROTTLE",
  "PERIOD_LOCK_PERMISSION",
  "RECOVERY_KEY_ALPHABET",
  "RECOVERY_KEY_LETTERS",
  "USERS_PERMISSION",
  "USER_CODE_PATTERN",
  "assertChannelCoverage",
  "authorize",
  "authorizeRecord",
  "authorizeScope",
  "canUse",
  "checkSecret",
  "createAccessSession",
  "createConfirmations",
  "createRedactor",
  "defineChannelRules",
  "definePermissions",
  "defineScopeDimensions",
  "isAccessError",
  "isDateLocked",
  "isLockDate",
  "isPeriodDomain",
  "isPermissionKey",
  "isSecretKind",
  "isUserCode",
  "lockedThrough",
  "mergePermissions",
  "mergeScopeDimensions",
  "newRecoveryKey",
  "normalizeRecoveryKey",
  "open",
  "outOfScope",
  "read",
  "recordInScope",
  "resolveSecretPolicy",
  "resolveThrottle",
  "scopeAllows",
  "scopeFilter",
  "scopeValues",
  "throttleDelay",
  "toScopes",
  "toSessionScopes",
  "write",
];

const NODE = ["DEFAULT_HASH_COST", "createSecretHasher"];

const SQLITE = [
  "ACCESS_MODULE",
  "ACCESS_SCHEMA_SQL",
  "ACCESS_SCHEMA_VERSION",
  "ACCESS_TABLES",
  "ADMIN_ROLE_KEY",
  "accessSchemaVersion",
  "builtinRoleId",
  "createAccessStore",
  "createPeriodLockGuard",
  "migrateAccessSchema",
];

const REACT = [
  "ACCESS_SCREEN_TEXTS",
  "AccessProvider",
  "AccessTextsProvider",
  "AdminPasswordDialog",
  "AuditScreen",
  "LockScreen",
  "PeriodLockScreen",
  "RecoveryKeyDialog",
  "RoleDialog",
  "RolesScreen",
  "ScopeEditor",
  "UnitsScreen",
  "UserDialog",
  "UsersScreen",
  "useAccess",
  "useAccessTexts",
];

const names = (entry: object): string[] => Object.keys(entry).sort();

describe("public surface", () => {
  test("should export exactly the documented names from each entry", () => {
    expect(names(index)).toEqual(INDEX);
    expect(names(node)).toEqual(NODE);
    expect(names(sqlite)).toEqual(SQLITE);
    expect(names(react)).toEqual(REACT);
  });

  test("should no longer export what the service engine dropped", () => {
    for (const gone of ["createRecordPrivacy", "createViewLog"])
      expect(gone in index).toBe(false);
    expect("journalViews" in sqlite).toBe(false);
  });
});
