import { isPermissionKey } from "../permissions/permissions";

/** A confirmation the administrator password gave: for what, until when. */
type Confirmation = { purpose: string; expiresAt: string };

/** Options of `createConfirmations`. */
type ConfirmationsOptions = {
  /** How long a confirmation holds when `grant` gets no end. Default 5 minutes. */
  minutes?: number;
  /** The clock in milliseconds; default `Date.now()`. */
  now?: () => number;
};

/** The short-lived confirmations of one session (`createConfirmations`). */
type Confirmations = {
  /** Holds `purpose` until `expiresAt` (the store's answer) or for the default minutes. */
  grant: (purpose: string, expiresAt?: string) => Confirmation;
  /** Whether `purpose` is confirmed now. */
  holds: (purpose: string) => boolean;
  /** Spends the confirmation of `purpose`: true when it held. */
  use: (purpose: string) => boolean;
  /** Drops one confirmation, or every one (on sign-out, lock or user change). */
  revoke: (purpose?: string) => void;
};

/**
 * Where the main process keeps what the administrator password confirmed (yönetici parolasıyla
 * kısa süreli onay): the store checks the password (`adminPassword.verify`) and answers until
 * when; the channel of a delete or a cancel then asks `holds` or `use` here. Kept in memory only:
 * a restart forgets every confirmation, and a session given them (`createAccessSession({
 * confirmations })`) revokes them on a sign-out, a lock, a sign-in and a user change.
 */
const createConfirmations = ({
  minutes = 5,
  now = () => Date.now(),
}: ConfirmationsOptions = {}): Confirmations => {
  if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 60)
    throw new TypeError(
      "createConfirmations: minutes is a whole number from 1 to 60"
    );
  const held = new Map<string, number>();
  const check = (purpose: unknown, caller: string): string => {
    if (!isPermissionKey(purpose))
      throw new TypeError(
        `${caller}: a purpose is a permission-like key (records.delete), received ${JSON.stringify(purpose)}`
      );
    return purpose;
  };
  const holds = (purpose: string): boolean => {
    const until = held.get(check(purpose, "Confirmations.holds"));
    if (until === undefined) return false;
    if (until > now()) return true;
    held.delete(purpose);
    return false;
  };
  return Object.freeze({
    grant: (purpose: string, expiresAt?: string) => {
      const key = check(purpose, "Confirmations.grant");
      const until =
        expiresAt === undefined
          ? now() + minutes * 60_000
          : Date.parse(expiresAt);
      if (Number.isNaN(until))
        throw new TypeError(
          `Confirmations.grant: expiresAt is an ISO 8601 instant, received ${JSON.stringify(expiresAt)}`
        );
      held.set(key, until);
      return { purpose: key, expiresAt: new Date(until).toISOString() };
    },
    holds,
    use: (purpose: string) => {
      if (!holds(purpose)) return false;
      held.delete(purpose);
      return true;
    },
    revoke: (purpose?: string) => {
      if (purpose === undefined) held.clear();
      else held.delete(check(purpose, "Confirmations.revoke"));
    },
  });
};

export type { Confirmation, Confirmations, ConfirmationsOptions };
export { createConfirmations };
