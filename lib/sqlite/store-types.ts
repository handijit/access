import type {
  AdminConfirmation,
  AuditFilter,
  AuditPage,
  CredentialResult,
  PeriodLockInput,
  PeriodLockRecord,
  RecoveryAdmin,
  RecoveryKeyResult,
  Role,
  RoleInput,
  ScopeAssignmentInput,
  SessionInfo,
  Unit,
  UnitInput,
  User,
  UserInput,
  Verification,
} from "@handijitcom/access";
import type { JournalVerification } from "@handijitcom/data/sqlite";

/** The roles of the file. */
type RolesApi = {
  /** Live roles: the administrator, the other built-in roles, then the others by name. */
  list: () => Role[];
  get: (id: string) => Role | undefined;
  /** Adds a role or changes one; the administrator role cannot be changed. */
  save: (input: RoleInput) => Role;
  /** Soft-deletes a role no live user has; built-in roles cannot be removed. */
  remove: (id: string, version: number) => void;
  /**
   * Makes the administrator role and the program's built-in roles that the file lacks (and
   * brings back one a sync removed). Idempotent; call it after the migration.
   */
  ensureBuiltins: () => { added: number };
};

/** The users of the file. */
type UsersApi = {
  /** Live users: active ones first, each group in Turkish alphabetical order. */
  list: () => User[];
  get: (id: string) => User | undefined;
  /** Adds a user or changes one (the first user: an active administrator with a password). */
  save: (input: UserInput) => User;
  /** Soft-deletes a user (never oneself, never the last active administrator). */
  remove: (id: string, version: number) => void;
  /** Replaces the records of scope dimensions the user is limited to. */
  setScopes: (
    userId: string,
    assignments: readonly ScopeAssignmentInput[]
  ) => Record<string, string[]>;
  /** The active administrators: whose password a recovery may set. */
  admins: () => RecoveryAdmin[];
  /** Whether users are on: at least one live user is active. */
  isEnabled: () => boolean;
};

/** The units that are only scopes (a branch, a sales channel): `access` keeps them. */
type UnitsApi = {
  /** Live units (of `kind`, when given): active ones first, then in Turkish order. */
  list: (kind?: string) => Unit[];
  get: (id: string) => Unit | undefined;
  /** Adds a unit or changes its name or status; its kind never changes. */
  save: (input: UnitInput) => Unit;
  /** Soft-deletes a unit no live user is limited to (make it passive instead). */
  remove: (id: string, version: number) => void;
};

/** The period locks of the file. */
type PeriodsApi = {
  list: () => PeriodLockRecord[];
  /** Locks `domain` through a day, or moves its lock (earlier or later). */
  lock: (input: PeriodLockInput) => PeriodLockRecord;
  /** Lifts the lock of `domain`. */
  unlock: (domain: string, version?: number) => void;
  /** The last closed day for `domain` (its own lock or the lock of every domain). */
  lockedThrough: (domain: string) => string | null;
  /** Whether a record of `domain` dated `date` is in a closed period. */
  isLocked: (domain: string, date: string) => boolean;
};

/** The recovery of a forgotten administrator password with a recovery key. */
type RecoveryApi = {
  /** Whether the lock screen can offer it, and the administrators it can be for. */
  status: () => { enabled: boolean; admins: RecoveryAdmin[] };
  /**
   * Makes the administrator's recovery key (or a new one in place of the old: then with the
   * administrator's password). The key is answered once; only its hash is kept, here only.
   */
  create: (input: {
    userId: string;
    password?: string | null;
  }) => RecoveryKeyResult;
  /**
   * Sets a new password for the administrator with their recovery key, offline. Wrong keys
   * count like wrong passwords; a key that worked is spent.
   */
  recover: (input: {
    userId: string;
    key: string;
    secret: string;
  }) => CredentialResult;
};

/** The computer's opening password (açılış parolası): asked before the program opens. */
type OpeningApi = {
  status: () => { on: boolean };
  /**
   * Sets the opening password (the password policy applies), or removes it with null. The
   * channel asks for the user permission; the password is this computer's, never synced.
   */
  set: (input: { password: string | null }) => CredentialResult;
  /** Checks the opening password, counting misses; right when none is set. */
  verify: (input: { password: string }) => CredentialResult;
};

/**
 * The administrator password (yönetici parolası): a password of its own, apart from every
 * user's, that confirms a delete or a cancel for a few minutes.
 */
type AdminPasswordApi = {
  status: () => { set: boolean };
  /** Sets it, or changes it with the current one (which then counts as a try). */
  set: (input: {
    current?: string | null;
    password: string;
  }) => CredentialResult;
  /**
   * Checks it for `purpose` (a key such as `records.delete`), counting misses; the answer says
   * until when the confirmation holds (`confirmMinutes`), for `createConfirmations`.
   */
  verify: (input: { password: string; purpose: string }) => AdminConfirmation;
};

/** Data's journal as the audit screen (Denetim) reads it. */
type AuditApi = {
  list: (filter?: AuditFilter) => AuditPage;
  /** The tables the journal names, for the screen's filter. */
  tables: () => string[];
  /** Data's check of the journal's chain. */
  verify: () => JournalVerification;
};

/** The users, roles, scope units, sign-in, recovery and period locks of one data file. */
type AccessStore = {
  roles: RolesApi;
  users: UsersApi;
  units: UnitsApi;
  periods: PeriodsApi;
  recovery: RecoveryApi;
  opening: OpeningApi;
  adminPassword: AdminPasswordApi;
  audit: AuditApi;
  /** What a session is rebuilt from (`createAccessSession`'s `load`). */
  session: (userId: string | null) => SessionInfo;
  /**
   * Checks a code and secret, counting misses: after the policy's tries the user waits, longer
   * each time.
   */
  signIn: (input: { code: string; secret: string }) => Verification;
  /** A user changes their own PIN or password, with the current one. */
  changeOwnSecret: (input: {
    userId: string;
    current: string;
    next: string;
  }) => CredentialResult;
  /**
   * A user without a secret on this computer (synced from another) sets one: the first on
   * the computer must be an administrator's password; any later one needs an administrator's
   * approval (their code and password, counted as a sign-in).
   */
  claimSecret: (input: {
    code: string;
    secret: string;
    approver?: { code: string; secret: string } | null;
  }) => CredentialResult;
  /**
   * Turns users off: an active administrator with their password. Every active user becomes
   * passive (synced); nobody is deleted and the program opens to whoever sits at it.
   */
  disableAll: (input: { userId: string; password: string }) => CredentialResult;
};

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
};
