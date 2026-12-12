import { mergeTexts } from "@handijitcom/app-kit";

import type { SessionView, Verdict } from "../authorize/authorize";
import {
  authorize,
  authorizeRecord,
  authorizeScope,
} from "../authorize/authorize";
import type { Requirement } from "../channels/channel-rules";
import type { Confirmations } from "../confirm/confirmations";
import type { PermissionRegistry } from "../permissions/permissions";
import type { RecordScope, ScopeRegistry, Scopes } from "../scopes/scopes";
import { toSessionScopes } from "../scopes/scopes";
import { ACCESS_TEXTS } from "../texts/access.texts";
import type { AccessTextOverrides } from "../texts/access.texts";
import type {
  CredentialRefusal,
  CredentialResult,
  SessionInfo,
  SessionUser,
  UserTile,
  Verification,
} from "../../types/users";

/** How the session reaches the store (in the data process, so each call may be async). */
type SessionCalls = {
  /** The store's `signIn`: checks a code and secret, counting misses. */
  verify: (input: {
    code: string;
    secret: string;
  }) => Verification | Promise<Verification>;
  /** The store's `session`: whether users are on, the tiles and the user now. */
  load: (userId: string | null) => SessionInfo | Promise<SessionInfo>;
  /**
   * The store's `opening.verify`: checks the opening password, counting misses. Needed only
   * when the store says the computer has one (`SessionInfo.opening`).
   */
  open?: (input: {
    password: string;
  }) => CredentialResult | Promise<CredentialResult>;
};

/** Options of `createAccessSession`. */
type AccessSessionOptions = {
  calls: SessionCalls;
  /** Minutes without activity before the session locks itself; 0 never. Default 0. */
  idleMinutes?: number;
  /** The clock in milliseconds; default `Date.now()`, read on every call. */
  now?: () => number;
  /** Where refusals take the permissions' labels from. */
  permissions?: PermissionRegistry;
  /** Where refusals take the scope dimensions' labels from. */
  dimensions?: ScopeRegistry;
  /** Replaces any of the package's sentences. */
  texts?: AccessTextOverrides;
  /**
   * The administrator password's confirmations of this screen (`createConfirmations`). When
   * given, the session forgets them all (`revoke()`) on a sign-out, a lock (also the idle one),
   * a sign-in and whenever a read drops or changes the user, so a confirmation one user gave
   * never lets another delete.
   */
  confirmations?: Confirmations;
};

/** What the lock screen and the menus show. */
type SessionStatus = {
  /**
   * False until a `refresh` (or a sign-in) has read the users once. Until then the session
   * fails closed: it reports users on with nobody signed in, so every guarded call is refused
   * as `signed_out`; the lock screen shows a wait (or the load's error) instead of tiles.
   */
  loaded: boolean;
  enabled: boolean;
  locked: boolean;
  user: SessionUser | null;
  tiles: readonly UserTile[];
  idleMinutes: number;
  /** The signed-in administrator has no recovery key on this computer yet. */
  needsRecoveryKey: boolean;
  /** Some active administrator has a recovery key here: the lock screen offers the way back. */
  canRecover: boolean;
  /**
   * The computer has an opening password nobody has typed since the program started: every
   * guarded call is refused as `locked` and the lock screen asks for it first (`openProgram`).
   */
  openingLocked: boolean;
};

/** A sign-in or unlock: the status after it, or the refusal. */
type SignInResult = { ok: true; status: SessionStatus } | CredentialRefusal;

/** The signed-in user of one screen (`createAccessSession`). */
type AccessSession = {
  status: () => SessionStatus;
  /**
   * Reads the users: once at start-up before the first window opens, then after a users write,
   * a restore or a sync. Drops a session gone stale. A load that fails rejects and leaves the
   * session as the last successful read left it (before the first one: refusing everything).
   */
  refresh: () => Promise<SessionStatus>;
  /** Signs a user in (from the lock screen, also as another user than the one who locked). */
  signIn: (input: { code: string; secret: string }) => Promise<SignInResult>;
  signOut: () => SessionStatus;
  /** Locks the program for the signed-in user; their work stays where it is. */
  lock: () => SessionStatus;
  /** Opens a locked session with the signed-in user's own secret. */
  unlock: (secret: string) => Promise<SignInResult>;
  /** Opens the program with its opening password; it stays open until the process ends. */
  openProgram: (password: string) => Promise<SignInResult>;
  /** Records activity (a key, a click): the idle time starts again. */
  touch: () => void;
  /** Locks the session when the idle time has passed; true when it locked now. */
  checkIdle: () => boolean;
  setIdleMinutes: (minutes: number) => void;
  /** What the guard decides from. */
  view: () => SessionView;
  /** The permissions answers are redacted for; null while users are off (nothing hidden). */
  permissions: () => ReadonlySet<string> | null;
  /**
   * The scopes lists are limited to; null while users are off. With users on and nobody signed
   * in (also before the first load) it fails closed as far as it can: every dimension of
   * `dimensions` maps to an empty set, so nothing of it is reachable. A dimension the session
   * was not given is missing from the map (not limited), so pass `dimensions` and guard a scoped
   * list with `check` first, as every guarded channel is.
   */
  scopes: () => Scopes | null;
  /** Who data's journal names for a write now; null while users are off or signed out. */
  actorId: () => string | null;
  /** May a call with `requirement` go through? */
  check: (requirement: Requirement | null) => Verdict;
  /**
   * Whether the user may use `permission` now (app-kit's `RecordScreen` `can`): always with users
   * off; never signed out, locked or behind the opening password.
   */
  can: (permission: string) => boolean;
  /**
   * May the user reach the record `valueId` of `dimension`? With users on, nobody signed in is
   * `signed_out` and a locked session `locked`, as for a read.
   */
  checkScope: (dimension: string, valueId: string) => Verdict;
  /**
   * May the user reach a record in every dimension it is classified by (`{ branch, instructor }`)?
   * Signed out and locked are refused first, as for `checkScope`.
   */
  checkRecord: (record: RecordScope) => Verdict;
};

// Before the first successful load nothing is known, so the session fails closed: users on,
// nobody signed in, no tiles. Every guarded call is refused until the store has answered.
const UNKNOWN: SessionInfo = Object.freeze({
  enabled: true,
  tiles: Object.freeze([]),
  user: null,
  hasRecoveryKey: false,
  opening: false,
});

// What `checkScope` asks of the session before it looks at the scopes: signed in, unlocked.
const SIGNED_IN: Requirement = Object.freeze({
  access: "read",
  permissions: Object.freeze([]),
});

const minutes = (value: unknown): number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? value
    : 0;

/**
 * Whether the status lets the user use `permission` now: with users off every permission, signed
 * in and unlocked (and the program opened) the role's ones, otherwise none. What a page passes as
 * app-kit's `RecordScreen` `can`: `can={(key) => canUse(status, key)}`.
 */
const canUse = (status: SessionStatus, permission: string): boolean =>
  status.loaded &&
  !status.openingLocked &&
  (!status.enabled ||
    (status.user !== null &&
      !status.locked &&
      status.user.permissions.includes(permission)));

/**
 * The signed-in user of one screen, kept in the main process (the renderer is told, never
 * trusted). Nothing here is persisted. A new session fails closed: until `refresh` (or a
 * sign-in) has read the users, it refuses every guarded call as `signed_out`, and a load that
 * fails keeps it that way; the host awaits `refresh()` at start-up and shows the error if it
 * rejects. With users on, the program starts signed out; with users off, the first refresh
 * opens it. The store keeps the users and the throttle; this keeps who is at the keyboard,
 * whether they locked and when they last did something. It runs no timer: the host calls
 * `checkIdle` from its own (app-kit's scheduler) and `touch` on input.
 */
const createAccessSession = ({
  calls,
  idleMinutes = 0,
  now = () => Date.now(),
  permissions: registry,
  dimensions,
  texts,
  confirmations,
}: AccessSessionOptions): AccessSession => {
  if (
    typeof calls !== "object" ||
    calls === null ||
    typeof calls.verify !== "function" ||
    typeof calls.load !== "function"
  )
    throw new TypeError(
      "createAccessSession: calls needs verify and load functions"
    );
  if (
    confirmations !== undefined &&
    (typeof confirmations !== "object" ||
      confirmations === null ||
      typeof confirmations.revoke !== "function")
  )
    throw new TypeError(
      "createAccessSession: confirmations comes from createConfirmations"
    );
  const words = mergeTexts(ACCESS_TEXTS, texts);
  let info: SessionInfo = UNKNOWN;
  let loaded = false;
  let userId: string | null = null;
  // The code the session was opened with: a restored backup may give the id to someone else.
  let userCode: string | null = null;
  let locked = false;
  let idle = minutes(idleMinutes);
  let lastActivity = now();
  // Whether the opening password was typed in this process.
  let opened = false;

  const openingLocked = (): boolean => info.opening && !opened;

  const status = (): SessionStatus => ({
    loaded,
    enabled: info.enabled,
    locked: info.enabled && info.user !== null && locked,
    user: info.enabled ? info.user : null,
    tiles: info.enabled ? info.tiles : [],
    idleMinutes: idle,
    needsRecoveryKey:
      info.enabled && info.user?.isAdmin === true && !info.user.hasRecoveryKey,
    canRecover: info.enabled && info.hasRecoveryKey,
    openingLocked: openingLocked(),
  });

  // Every confirmation the administrator password gave is forgotten with the user or the lock.
  const revokeConfirmations = (): void => {
    confirmations?.revoke();
  };

  const forget = (): void => {
    userId = null;
    userCode = null;
    locked = false;
    revokeConfirmations();
  };

  // Takes a read the store answered for the session's user now (`userCode`).
  const accept = (read: SessionInfo): SessionStatus => {
    info = read;
    loaded = true;
    if (!read.enabled || read.user === null || read.user.code !== userCode) {
      info = { ...read, user: null };
      forget();
    }
    return status();
  };

  const refresh = async (): Promise<SessionStatus> =>
    accept(await calls.load(userId));

  // The new user takes the session only once their read has come back: a load that rejects
  // leaves the session exactly as it was (a locked session stays locked for whoever locked it).
  const open = async (user: SessionUser): Promise<SignInResult> => {
    const read = await calls.load(user.id);
    revokeConfirmations();
    userId = user.id;
    userCode = user.code;
    locked = false;
    lastActivity = now();
    return { ok: true, status: accept(read) };
  };

  const signIn = async (input: {
    code: string;
    secret: string;
  }): Promise<SignInResult> => {
    const verdict = await calls.verify(input);
    return verdict.ok ? open(verdict.user) : verdict;
  };

  const unlock = async (secret: string): Promise<SignInResult> => {
    if (userCode === null)
      return {
        ok: false,
        code: "FORBIDDEN",
        reason: "signed_out",
        message: words.signIn.signedOut,
        retryAfterSeconds: null,
        attemptsLeft: null,
      };
    return signIn({ code: userCode, secret });
  };

  const openProgram = async (password: string): Promise<SignInResult> => {
    if (calls.open === undefined)
      throw new TypeError(
        "createAccessSession: calls.open checks the opening password"
      );
    const verdict = await calls.open({ password });
    if (!verdict.ok) return verdict;
    opened = true;
    lastActivity = now();
    return { ok: true, status: status() };
  };

  // Behind the opening password nothing goes through and nothing is shown: users on, locked,
  // no permission held.
  const view = (): SessionView =>
    openingLocked()
      ? { enabled: true, locked: true, permissions: new Set() }
      : {
          enabled: info.enabled,
          locked,
          permissions:
            info.user === null ? null : new Set(info.user.permissions),
        };

  const userScopes = (user: SessionUser): Scopes =>
    toSessionScopes(user.scopes, user.limitedDimensions) as Scopes;

  const closedScopes = (): Scopes =>
    new Map((dimensions?.keys ?? []).map((key) => [key, new Set<string>()]));

  // A refusal behind the opening password says what to type.
  const openingWords = (verdict: Verdict): Verdict =>
    !verdict.ok && openingLocked()
      ? { ...verdict, message: words.verdict.opening }
      : verdict;

  // What `checkScope` and `checkRecord` ask before the scopes: signed in, unlocked, opened.
  const gate = (): Verdict =>
    openingWords(
      authorize(SIGNED_IN, view(), {
        ...(texts === undefined ? {} : { texts }),
      })
    );

  const scopeOptions = {
    ...(dimensions === undefined ? {} : { dimensions }),
    ...(texts === undefined ? {} : { texts }),
  };

  return Object.freeze({
    status,
    refresh,
    signIn,
    signOut: () => {
      forget();
      info = { ...info, user: null };
      return status();
    },
    lock: () => {
      if (info.user !== null) locked = true;
      revokeConfirmations();
      return status();
    },
    unlock,
    openProgram,
    touch: () => {
      lastActivity = now();
    },
    checkIdle: () => {
      if (idle === 0 || !info.enabled || info.user === null || locked)
        return false;
      const at = now();
      // A clock set back starts a new idle period instead of waiting a negative time.
      if (at < lastActivity) {
        lastActivity = at;
        return false;
      }
      if (at - lastActivity < idle * 60_000) return false;
      locked = true;
      revokeConfirmations();
      return true;
    },
    setIdleMinutes: (value: number) => {
      idle = minutes(value);
    },
    view,
    permissions: () => {
      if (openingLocked()) return new Set<string>();
      return info.enabled ? new Set(info.user?.permissions ?? []) : null;
    },
    scopes: () => {
      if (openingLocked()) return closedScopes();
      if (!info.enabled) return null;
      if (info.user !== null) return userScopes(info.user);
      return closedScopes();
    },
    actorId: () =>
      info.enabled && !openingLocked() ? (info.user?.id ?? null) : null,
    check: (requirement: Requirement | null) =>
      openingWords(
        authorize(requirement, view(), {
          ...(registry === undefined ? {} : { permissions: registry }),
          ...(texts === undefined ? {} : { texts }),
        })
      ),
    can: (permission: string) => canUse(status(), permission),
    checkScope: (dimension: string, valueId: string) => {
      const through = gate();
      if (!through.ok) return through;
      // Through the gate, a user is signed in exactly when users are on.
      return authorizeScope(
        info.user === null ? null : userScopes(info.user),
        dimension,
        valueId,
        scopeOptions
      );
    },
    checkRecord: (record: RecordScope) => {
      const through = gate();
      if (!through.ok) return through;
      return authorizeRecord(
        info.user === null ? null : userScopes(info.user),
        record,
        scopeOptions
      );
    },
  });
};

export type {
  AccessSession,
  AccessSessionOptions,
  SessionCalls,
  SessionStatus,
  SignInResult,
};
export { canUse, createAccessSession };
