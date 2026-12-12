import type { SessionStatus, SignInResult } from "../shared/session/session";
import type {
  AuditCheck,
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
} from "./records";
import type {
  AdminConfirmation,
  CredentialResult,
  RecoveryKeyResult,
} from "./users";

/** An administrator a recovery can be for (`store.recovery.status`). */
type RecoveryAdmin = {
  id: string;
  name: string;
  code: string;
  hasRecoveryKey: boolean;
};

/**
 * What the screens of `@handijitcom/access/react` call, as a page reaches the main process (over
 * the preload bridge). The host implements it on its session (`createAccessSession`) and the
 * store (`createAccessStore`), behind its channel rules: each method is the store's or the
 * session's of the same name, made async. A refusal of the store's (an `AccessError`, data's
 * `VERSION_CONFLICT`) rejects with the error, whose Turkish message the screen shows.
 */
type AccessClient = {
  session: {
    status: () => Promise<SessionStatus>;
    signIn: (input: { code: string; secret: string }) => Promise<SignInResult>;
    signOut: () => Promise<SessionStatus>;
    unlock: (secret: string) => Promise<SignInResult>;
    openProgram: (password: string) => Promise<SignInResult>;
    claimSecret: (input: {
      code: string;
      secret: string;
      approver?: { code: string; secret: string } | null;
    }) => Promise<CredentialResult>;
    /** The administrators a recovery can be for (`store.recovery.status`). */
    recoveryAdmins: () => Promise<RecoveryAdmin[]>;
    recover: (input: {
      userId: string;
      key: string;
      secret: string;
    }) => Promise<CredentialResult>;
  };
  users: {
    list: () => Promise<User[]>;
    save: (input: UserInput) => Promise<User>;
    remove: (id: string, version: number) => Promise<void>;
    setScopes: (
      userId: string,
      assignments: readonly ScopeAssignmentInput[]
    ) => Promise<Record<string, string[]>>;
  };
  roles: {
    list: () => Promise<Role[]>;
    save: (input: RoleInput) => Promise<Role>;
    remove: (id: string, version: number) => Promise<void>;
  };
  units: {
    list: (kind?: string) => Promise<Unit[]>;
    save: (input: UnitInput) => Promise<Unit>;
    remove: (id: string, version: number) => Promise<void>;
  };
  periods: {
    list: () => Promise<PeriodLockRecord[]>;
    lock: (input: PeriodLockInput) => Promise<PeriodLockRecord>;
    unlock: (domain: string, version?: number) => Promise<void>;
  };
  recovery: {
    create: (input: {
      userId: string;
      password?: string | null;
    }) => Promise<RecoveryKeyResult>;
  };
  audit: {
    list: (filter?: AuditFilter) => Promise<AuditPage>;
    tables: () => Promise<string[]>;
    verify: () => Promise<AuditCheck>;
  };
  adminPassword: {
    verify: (input: {
      password: string;
      purpose: string;
    }) => Promise<AdminConfirmation>;
  };
};

export type { AccessClient, RecoveryAdmin };
