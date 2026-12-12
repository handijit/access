import { isCalendarDate } from "@handijitcom/data";

/** The domain of a lock that holds for every package's dated records. */
const ALL_DOMAINS = "*";

const DOMAIN_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;

/**
 * Whether `value` names a lock's domain: `*` (every package) or a package's short name, the
 * table prefix without its `_` (`workorder`, `treasury`, `paket_lastik`; ORTAK §2).
 */
const isPeriodDomain = (value: unknown): value is string =>
  typeof value === "string" &&
  (value === ALL_DOMAINS || DOMAIN_PATTERN.test(value));

/** Whether `value` is a calendar day the lock can take: `YYYY-MM-DD` from the year 1. */
const isLockDate = (value: unknown): value is string =>
  isCalendarDate(value) && value >= "0001-01-01";

/** One lock: every record of `domain` dated on or before `lockedThrough` is closed. */
type PeriodLock = { domain: string; lockedThrough: string };

/**
 * The last closed day for `domain`: the latest of its own lock and the lock of every domain
 * (`*`); null when neither is locked.
 */
const lockedThrough = (
  locks: Iterable<PeriodLock>,
  domain: string
): string | null => {
  let through: string | null = null;
  for (const lock of locks)
    if (
      (lock.domain === domain || lock.domain === ALL_DOMAINS) &&
      (through === null || lock.lockedThrough > through)
    )
      through = lock.lockedThrough;
  return through;
};

/**
 * Whether a record dated `date` is in a closed period: on or before `through`. A calendar day
 * compares as text (`YYYY-MM-DD`), so no time zone enters the decision (ORTAK §5: the day is
 * the company's, written as such).
 */
const isDateLocked = (date: string, through: string | null): boolean =>
  through !== null && date <= through;

export type { PeriodLock };
export { ALL_DOMAINS, isDateLocked, isLockDate, isPeriodDomain, lockedThrough };
