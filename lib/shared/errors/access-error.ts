import { isServiceError, ServiceError } from "@handijitcom/data";
import type { FieldIssue, ServiceErrorOptions } from "@handijitcom/data";

/** Why an operation was refused, in the refusal codes every package shares (ORTAK §10). */
type AccessErrorCode =
  /** The input breaks a rule; `fields` names each field and what to do. */
  | "INVALID"
  /** The record does not exist (any more). */
  | "NOT_FOUND"
  /** The record's state forbids it; `details.reason` says which state (`AccessConflictReason`). */
  | "CONFLICT"
  /** A write dated inside a locked period. */
  | "PERIOD_LOCKED";

/**
 * What a `CONFLICT` refusal of the store met (`details.reason`): the administrator role, which
 * cannot change; a built-in role, which cannot be removed; a role or a unit still in use; the
 * last active administrator; a user removing themselves.
 */
type AccessConflictReason =
  "admin_role" | "builtin_role" | "in_use" | "last_admin" | "self";

/**
 * A refusal with a sentence for the user (`message`, Turkish by default), a `code`, the fields
 * to correct and, for a `CONFLICT`, its `details.reason`: `@handijitcom/data`'s `ServiceError`,
 * so the data process's bridge carries it to a screen with its class, code, fields and details.
 * The store and the period lock hook throw it.
 */
class AccessError extends ServiceError<AccessErrorCode> {
  constructor(
    message: string,
    code: AccessErrorCode,
    options: ServiceErrorOptions = {}
  ) {
    super(message, code, options);
    this.name = "AccessError";
  }
}

/** True for an `AccessError`, also one from another copy of this package or another process. */
const isAccessError = (value: unknown): value is AccessError =>
  isServiceError(value, "AccessError");

export type { AccessConflictReason, AccessErrorCode, FieldIssue };
export { AccessError, isAccessError };
