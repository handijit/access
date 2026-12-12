import { fillText, mergeTexts } from "@handijitcom/app-kit";

import type { Requirement } from "../channels/channel-rules";
import type { PermissionRegistry } from "../permissions/permissions";
import type { RecordScope, ScopeRegistry, Scopes } from "../scopes/scopes";
import { outOfScope, scopeAllows } from "../scopes/scopes";
import { ACCESS_TEXTS } from "../texts/access.texts";
import type { AccessTextOverrides } from "../texts/access.texts";

/** What the guard knows about the session when it decides. */
type SessionView = {
  /** False while no user is active: everything is allowed and nothing hidden. */
  enabled: boolean;
  /** The signed-in user locked the program (or it locked itself after the idle time). */
  locked: boolean;
  /** The signed-in user's permissions; null when nobody is signed in. */
  permissions: ReadonlySet<string> | null;
};

/**
 * Why a call may not go through. The code is always `FORBIDDEN` (ORTAK §10); the reason tells
 * nobody signed in, a locked program, a missing permission and a record outside the scopes apart.
 */
type RefusalReason =
  "signed_out" | "locked" | "missing_permission" | "out_of_scope";

/** The guard's answer: through, or refused with a sentence and the missing permissions. */
type Verdict =
  | { ok: true }
  | {
      ok: false;
      code: "FORBIDDEN";
      reason: RefusalReason;
      message: string;
      /** The permissions the user lacks (`missing_permission`); empty otherwise. */
      missing: string[];
    };

/** Options of `authorize`. */
type AuthorizeOptions = {
  /** Where the refusal takes the permissions' labels from; without it, the keys. */
  permissions?: PermissionRegistry;
  /** Replaces any of the package's sentences. */
  texts?: AccessTextOverrides;
};

/** Options of `authorizeScope`. */
type AuthorizeScopeOptions = {
  /** Where the refusal takes the dimension's label from; without it, the key. */
  dimensions?: ScopeRegistry;
  texts?: AccessTextOverrides;
};

const ALLOWED: Verdict = Object.freeze({ ok: true });

const refused = (
  reason: RefusalReason,
  message: string,
  missing: string[] = []
): Verdict => ({ ok: false, code: "FORBIDDEN", reason, message, missing });

/**
 * Whether the session may make a call that needs `requirement`. With users off (`enabled`
 * false), an open channel or a channel no rule decides (`requirement` null), the call goes
 * through. Otherwise the call is `FORBIDDEN`: nobody signed in (`signed_out`), a locked session
 * (`locked`), or missing permissions (`missing_permission`, their labels in the sentence).
 */
const authorize = (
  requirement: Requirement | null,
  session: SessionView,
  { permissions, texts }: AuthorizeOptions = {}
): Verdict => {
  if (!session.enabled || requirement === null || requirement.access === "open")
    return ALLOWED;
  const words = mergeTexts(ACCESS_TEXTS, texts).verdict;
  if (session.permissions === null)
    return refused("signed_out", words.signedOut);
  if (session.locked) return refused("locked", words.locked);
  const held = session.permissions;
  const missing = requirement.permissions.filter(
    (permission) => !held.has(permission)
  );
  if (missing.length === 0) return ALLOWED;
  const labels = missing
    .map((permission) => permissions?.label(permission) ?? permission)
    .join(", ");
  return refused(
    "missing_permission",
    fillText(words.forbidden, { permissions: labels }),
    missing
  );
};

/**
 * Whether the session's scopes reach the record `valueId` of `dimension` (a branch, a
 * warehouse); `out_of_scope` with the dimension's label when they do not. Null scopes (users off) and a dimension the user is not limited in reach every
 * record.
 */
const authorizeScope = (
  scopes: Scopes | null,
  dimension: string,
  valueId: string,
  { dimensions, texts }: AuthorizeScopeOptions = {}
): Verdict => {
  if (scopeAllows(scopes, dimension, valueId)) return ALLOWED;
  const words = mergeTexts(ACCESS_TEXTS, texts).verdict;
  return refused(
    "out_of_scope",
    fillText(words.outOfScope, {
      dimension: dimensions?.label(dimension) ?? dimension,
    })
  );
};

/**
 * Whether the session's scopes reach a record in every dimension it is classified by (a session
 * by its branch and its instructor): the first dimension outside a limit is `out_of_scope` with
 * its label. Null scopes (users off) reach every record.
 */
const authorizeRecord = (
  scopes: Scopes | null,
  record: RecordScope,
  options: AuthorizeScopeOptions = {}
): Verdict => {
  const dimension = outOfScope(scopes, record);
  return dimension === null
    ? ALLOWED
    : authorizeScope(new Map([[dimension, new Set()]]), dimension, "", options);
};

export type {
  AuthorizeOptions,
  AuthorizeScopeOptions,
  RefusalReason,
  SessionView,
  Verdict,
};
export { authorize, authorizeRecord, authorizeScope };
