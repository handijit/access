import { isDateLocked, isLockDate, isPeriodDomain } from "@handijitcom/access";
import type { PeriodLockRecord } from "@handijitcom/access";
import type { Row } from "@handijitcom/data";

import type { StoreContext } from "./context";
import { periodLockId } from "./ids";
import type { PeriodsApi } from "./store-types";

const toRecord = (row: Row): PeriodLockRecord => ({
  id: row.id as string,
  version: row.version as number,
  domain: row.domain as string,
  lockedThrough: row.locked_through as string,
  reason: row.reason as string,
  updatedAt: row.updated_at as string,
});

/** The period locks of the file: one row per domain, with an id derived from the domain. */
const createPeriods = (ctx: StoreContext): PeriodsApi => {
  const { stores, texts } = ctx;
  const store = stores.periodLock;

  const lockedThrough = (domain: string): string | null =>
    ctx.get<{ through: string | null }>(
      "SELECT max(locked_through) AS through FROM access_period_lock WHERE deleted_at IS NULL AND domain IN ('*', ?)",
      domain
    )?.through ?? null;

  const checkDomain = (domain: unknown): string => {
    if (!isPeriodDomain(domain))
      return ctx.fail("INVALID", texts.periods.domain, { field: "domain" });
    return domain;
  };

  return {
    list: () => store.list({ orderBy: "domain" }).map(toRecord),
    lock: ({ domain, through, reason = "", version }) =>
      ctx.transaction(() => {
        const key = checkDomain(domain);
        if (!isLockDate(through))
          ctx.fail("INVALID", texts.periods.date, { field: "through" });
        const values = {
          domain: key,
          locked_through: through,
          reason: typeof reason === "string" ? reason.trim() : "",
        };
        const id = periodLockId(key);
        const stored = store.get(id, { deleted: true });
        if (stored === undefined)
          return toRecord(store.insert({ id, ...values }));
        // A lifted lock comes back as the same row; `version` is the live lock's, when it is.
        if (stored.deleted_at !== null) {
          const restored = store.restore(id, stored.version as number);
          return toRecord(store.update(id, restored.version as number, values));
        }
        return toRecord(
          store.update(id, version ?? (stored.version as number), values)
        );
      }),
    unlock: (domain, version) =>
      ctx.transaction(() => {
        const id = periodLockId(checkDomain(domain));
        const stored = store.get(id);
        if (stored === undefined) return;
        store.remove(id, version ?? (stored.version as number));
      }),
    lockedThrough: (domain) => lockedThrough(checkDomain(domain)),
    isLocked: (domain, date) => {
      if (!isLockDate(date))
        throw new TypeError(
          `periods.isLocked: date is a calendar day YYYY-MM-DD, received ${JSON.stringify(date)}`
        );
      return isDateLocked(date, lockedThrough(checkDomain(domain)));
    },
  };
};

export { createPeriods };
