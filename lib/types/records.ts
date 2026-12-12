import type { JsonValue } from "@handijitcom/data";

import type { SecretKind } from "../shared/secrets/secret-rules";

/** A role as the role editor shows it. */
type Role = {
  id: string;
  version: number;
  /** The built-in role's key (`admin`, `technician`); null for a role the users made. */
  builtin: string | null;
  name: string;
  description: string;
  /** The role holds every permission, present and future, and cannot be changed. */
  isAdmin: boolean;
  /** Its permissions, in the registry's order (every one for the administrator). */
  permissions: string[];
  /**
   * The scope dimensions its users reach only their own records of (a technician's work
   * orders): a user with no record assigned in one reaches nothing of it. None for the
   * administrator.
   */
  limitedDimensions: string[];
  /** Live users with this role. */
  userCount: number;
  createdAt: string;
  updatedAt: string;
};

/** A new role, or the changes of one (`version` is then the one the editor read). */
type RoleInput = {
  id?: string | null;
  version?: number;
  name: string;
  description?: string;
  permissions: readonly string[];
  /** The dimensions it limits its users in; left out, a new role limits none and a saved one keeps its own. */
  limitedDimensions?: readonly string[];
};

/** Whether a user (or a unit) may be used. */
type UserStatus = "active" | "passive";

/** A user as the users screen shows it. */
type User = {
  id: string;
  version: number;
  name: string;
  code: string;
  roleId: string;
  roleName: string;
  isAdmin: boolean;
  secretKind: SecretKind;
  status: UserStatus;
  /** Whether the user has a PIN or password on this computer. */
  hasSecret: boolean;
  /** The last sign-in on this computer. */
  lastSignInAt: string | null;
  /** Until when sign-in at this computer waits after wrong tries; null when it does not. */
  lockedUntil: string | null;
  /** Whether the user (an administrator) has a recovery key on this computer. */
  hasRecoveryKey: boolean;
  /** Per scope dimension the ids the user is limited to. */
  scopes: Record<string, string[]>;
  createdAt: string;
  updatedAt: string;
};

/**
 * A new user, or the changes of one (`version` is then the one the screen read). `secret`
 * sets the PIN or password on this computer; null keeps the one there (required for a new
 * user and when the kind changes).
 */
type UserInput = {
  id?: string | null;
  version?: number;
  name: string;
  code: string;
  roleId: string;
  secretKind: SecretKind;
  secret?: string | null;
  /** Default `active`. */
  status?: UserStatus;
};

/** One record of a scope dimension a user is limited to. */
type ScopeAssignmentInput = { dimension: string; valueId: string };

/** A unit that is only a scope (a branch, a sales channel), as the units screen shows it. */
type Unit = {
  id: string;
  version: number;
  /** The scope dimension's key (`branch`, `channel`). */
  kind: string;
  name: string;
  /** A passive unit stays in the scopes that name it and is offered for nothing new. */
  status: UserStatus;
  /** Live users limited to it. */
  userCount: number;
  createdAt: string;
  updatedAt: string;
};

/** A new unit, or the changes of one (`version` is then the one the screen read). */
type UnitInput = {
  id?: string | null;
  version?: number;
  /** A dimension of the store whose value type is `ACCESS_UNIT_TYPE`; fixed once made. */
  kind: string;
  name: string;
  /** Default `active`. */
  status?: UserStatus;
};

/** A lock of a period as the period lock screen shows it. */
type PeriodLockRecord = {
  id: string;
  version: number;
  domain: string;
  lockedThrough: string;
  reason: string;
  updatedAt: string;
};

/** A period to lock (or to move the lock of). */
type PeriodLockInput = {
  /** `*` for every package, or a package's short name (`workorder`, `treasury`). */
  domain: string;
  /** The last closed day, `YYYY-MM-DD`. */
  through: string;
  reason?: string;
  /** The version the screen read, when the lock exists. */
  version?: number;
};

/** What a journal entry did (data's `JournalOp`). */
type AuditOp = "insert" | "update" | "delete" | "restore" | "purge" | "event";

/** Data's check of the journal's chain (`JournalVerification`), as the audit screen reads it. */
type AuditCheck =
  | { ok: true; count: number; lastHash: string }
  | { ok: false; seq: number; problem: "hash" | "link" };

/** What the audit screen filters data's journal by. */
type AuditFilter = {
  /** Written by this user. */
  userId?: string;
  /** Written by the users who have this role now. */
  roleId?: string;
  /** Of this table. */
  table?: string;
  /** At or after this instant (the start of a day in the company's time zone). */
  from?: string;
  /** Before this instant. */
  until?: string;
  /** Older than this seq: the next page. */
  before?: number;
  /** At most this many, 1–500. Default 200. */
  limit?: number;
};

/** One entry of the journal as the audit screen shows it. */
type AuditEntry = {
  seq: number;
  at: string;
  actorUserId: string | null;
  /** The writer's name (also of a removed user); null for a write by nobody (a sync). */
  actorName: string | null;
  table: string;
  rowId: string;
  op: AuditOp;
  /** An event's type (`access.sign_in`); null for a change of a row. */
  event: string | null;
  /** Per field `[before, after]`, or an event's facts. */
  changes: Record<string, JsonValue>;
  reason: string | null;
};

/** A page of the audit screen, newest first. */
type AuditPage = { rows: AuditEntry[]; more: boolean };

export type {
  AuditCheck,
  AuditEntry,
  AuditFilter,
  AuditOp,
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
};
