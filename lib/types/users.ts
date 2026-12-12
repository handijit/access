import type { SecretKind } from "../shared/secrets/secret-rules";

/** A user as the lock screen lists it. */
type UserTile = {
  id: string;
  name: string;
  code: string;
  roleName: string;
  secretKind: SecretKind;
  /** Whether the user has a PIN or password on this computer (a synced user may not yet). */
  hasSecret: boolean;
};

/** The signed-in user: the tile, the role, the permissions and the scopes. */
type SessionUser = UserTile & {
  roleId: string;
  /** The role holds every permission, present and future. */
  isAdmin: boolean;
  /** The role's permissions, in the registry's order. */
  permissions: readonly string[];
  /** Per scope dimension the ids the user is limited to; a dimension absent is not limited. */
  scopes: Readonly<Record<string, readonly string[]>>;
  /**
   * The dimensions the role limits its users in (a technician to their own work orders): in
   * each, the user reaches only the records of `scopes`, nothing when none is assigned.
   */
  limitedDimensions: readonly string[];
  /** Whether this administrator has a recovery key on this computer. */
  hasRecoveryKey: boolean;
};

/** What a session is rebuilt from: whether users are on, the tiles and the user now. */
type SessionInfo = {
  /** True while at least one user is active. */
  enabled: boolean;
  /** The active users, in Turkish alphabetical order. */
  tiles: readonly UserTile[];
  /** The user asked for, when active; null otherwise. */
  user: SessionUser | null;
  /** Whether an active administrator has a recovery key on this computer. */
  hasRecoveryKey: boolean;
  /** Whether this computer asks for the opening password before the program opens. */
  opening: boolean;
};

/** Why a credential was refused, in the refusal codes every package shares (ORTAK §10). */
type CredentialRefusalCode =
  /** No live user has the code, or the administrator has no recovery key (`no_key`). */
  | "NOT_FOUND"
  /** The user is passive, has no secret here yet, or users are off. */
  | "WRONG_STATUS"
  /** The secret or the key is wrong, or the new secret breaks the policy. */
  | "INVALID"
  /** Too many wrong tries; `retryAfterSeconds` says how long to wait. */
  | "BLOCKED"
  /** Nobody is signed in, or only an (active) administrator may do it. */
  | "FORBIDDEN"
  /** The user already has a secret on this computer. */
  | "CONFLICT";

/** Which refusal of its code a credential met; null when the code says it all. */
type CredentialRefusalReason =
  /** `WRONG_STATUS`: the user is passive. */
  | "passive"
  /** `WRONG_STATUS`: no PIN or password on this computer yet (`claimSecret`). */
  | "no_secret"
  /** `WRONG_STATUS`: users are off; nothing asks for a secret. */
  | "users_off"
  /** `INVALID`: the secret is wrong; `attemptsLeft` says how many tries remain before a wait. */
  | "wrong_secret"
  /** `INVALID`: the recovery key is wrong. */
  | "wrong_key"
  /** `BLOCKED`: too many wrong tries; `retryAfterSeconds` is the wait. */
  | "too_many_attempts"
  /** `FORBIDDEN`: nobody is signed in. */
  | "signed_out"
  /** `CONFLICT`: the user already has a secret on this computer. */
  | "secret_set"
  /** `NOT_FOUND`: no recovery key exists for the administrator. */
  | "no_key";

/** A refused credential, with the sentence to show and the facts of the wait. */
type CredentialRefusal = {
  ok: false;
  code: CredentialRefusalCode;
  reason: CredentialRefusalReason | null;
  message: string;
  /** Seconds until the next try (`too_many_attempts`); null otherwise. */
  retryAfterSeconds: number | null;
  /** Tries left before a wait (`wrong_secret`, `wrong_key`); null otherwise. */
  attemptsLeft: number | null;
};

/** A sign-in check: the user, or the refusal. */
type Verification = { ok: true; user: SessionUser } | CredentialRefusal;

/** A change made with a secret (one's own PIN, a claim, turning users off, a recovery). */
type CredentialResult = { ok: true; message: string } | CredentialRefusal;

/** The administrator password confirmed `purpose` until `expiresAt`, or the refusal. */
type AdminConfirmation =
  | { ok: true; purpose: string; expiresAt: string; message: string }
  | CredentialRefusal;

/** A recovery key was made: shown once, never stored in the clear. */
type RecoveryKeyResult = { ok: true; key: string } | CredentialRefusal;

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
};
