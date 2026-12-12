// The pure entry: what every process may load (main, the data process, a preload, a page).

export type {
  Access,
  ChannelCoverage,
  ChannelRule,
  ChannelRules,
  CoverageOptions,
  Requirement,
} from "./shared/channels/channel-rules";
export {
  assertChannelCoverage,
  defineChannelRules,
  open,
  read,
  write,
} from "./shared/channels/channel-rules";
export type {
  AuthorizeOptions,
  AuthorizeScopeOptions,
  RefusalReason,
  SessionView,
  Verdict,
} from "./shared/authorize/authorize";
export {
  authorize,
  authorizeRecord,
  authorizeScope,
} from "./shared/authorize/authorize";
export type {
  Confirmation,
  Confirmations,
  ConfirmationsOptions,
} from "./shared/confirm/confirmations";
export { createConfirmations } from "./shared/confirm/confirmations";
export type {
  AccessConflictReason,
  AccessErrorCode,
  FieldIssue,
} from "./shared/errors/access-error";
export { AccessError, isAccessError } from "./shared/errors/access-error";
export type { PeriodLock } from "./shared/period/period-lock";
export {
  ALL_DOMAINS,
  isDateLocked,
  isLockDate,
  isPeriodDomain,
  lockedThrough,
} from "./shared/period/period-lock";
export type {
  PermissionRegistry,
  PermissionSpec,
} from "./shared/permissions/permissions";
export {
  ACCESS_PERMISSIONS,
  AUDIT_PERMISSION,
  definePermissions,
  isPermissionKey,
  mergePermissions,
  PERIOD_LOCK_PERMISSION,
  USERS_PERMISSION,
} from "./shared/permissions/permissions";
export type { RecoveryKeyOptions } from "./shared/recovery/recovery-key";
export {
  newRecoveryKey,
  normalizeRecoveryKey,
  RECOVERY_KEY_ALPHABET,
  RECOVERY_KEY_LETTERS,
} from "./shared/recovery/recovery-key";
export type { RedactionRule, Redactor } from "./shared/redact/redact";
export { createRedactor } from "./shared/redact/redact";
export type {
  RecordScope,
  ScopeDimensionSpec,
  ScopeFilter,
  ScopeRegistry,
  Scopes,
} from "./shared/scopes/scopes";
export {
  ACCESS_UNIT_TYPE,
  defineScopeDimensions,
  mergeScopeDimensions,
  outOfScope,
  recordInScope,
  scopeAllows,
  scopeFilter,
  scopeValues,
  toScopes,
  toSessionScopes,
} from "./shared/scopes/scopes";
export type { SecretKind, SecretPolicy } from "./shared/secrets/secret-rules";
export {
  checkSecret,
  DEFAULT_SECRET_POLICY,
  isSecretKind,
  isUserCode,
  resolveSecretPolicy,
  USER_CODE_PATTERN,
} from "./shared/secrets/secret-rules";
export type {
  AccessSession,
  AccessSessionOptions,
  SessionCalls,
  SessionStatus,
  SignInResult,
} from "./shared/session/session";
export { canUse, createAccessSession } from "./shared/session/session";
export type {
  AccessTextOverrides,
  AccessTexts,
} from "./shared/texts/access.texts";
export { ACCESS_TEXTS } from "./shared/texts/access.texts";
export type { ThrottlePolicy } from "./shared/throttle/throttle";
export {
  DEFAULT_THROTTLE,
  resolveThrottle,
  throttleDelay,
} from "./shared/throttle/throttle";
export type { AccessClient, RecoveryAdmin } from "./types/client";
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
} from "./types/records";
export type {
  AdminConfirmation,
  CredentialRefusal,
  CredentialRefusalCode,
  CredentialRefusalReason,
  CredentialResult,
  RecoveryKeyResult,
  SessionInfo,
  SessionUser,
  UserTile,
  Verification,
} from "./types/users";
