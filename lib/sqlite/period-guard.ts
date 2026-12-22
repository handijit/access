import { fillText, mergeTexts } from "@handijitcom/app-kit";
import { ACCESS_TEXTS, AccessError, isLockDate } from "@handijitcom/access";
import type { AccessTextOverrides } from "@handijitcom/access";
import type {
  SqlConnection,
  SqlStatement,
  WriteEvent,
} from "@handijitcom/data/sqlite";

/** Options of `createPeriodLockGuard`. */
type PeriodLockGuardOptions = {
  /**
   * The dated tables and the calendar-day column (or columns) a lock reads in each:
   * `{ workorder_work_order: "completed_on", treasury_movement: ["date", "value_date"] }`.
   */
  tables: Readonly<Record<string, string | readonly string[]>>;
  /** Replaces any of the package's sentences. */
  texts?: AccessTextOverrides;
};

/** A lock day as the user reads it: "2026-12-31" is "31.12.2026". */
const readable = (day: string): string => day.split("-").reverse().join(".");

const NAME = /^[a-z][a-z0-9_]{0,62}$/;

/**
 * The period lock's write hook (the rule in `access`, the check in data's
 * store): pass it as `createDataContext`'s `beforeWrite`, or call it from the host's own hook.
 * A write to a listed table whose day, before or after the change, is on or before the lock of
 * the table's package (its prefix without `_`) or of every package (`*`) throws `AccessError`
 * (`PERIOD_LOCKED`) and the store's transaction rolls back: a locked record is not added,
 * changed, deleted or restored, and a reversing row cannot be dated into the locked period.
 * Writing a reversing row's bond (`reversed_by`) on a locked row stays allowed, so a record
 * of a closed period can be reversed by a row dated in an open one. Local columns are never
 * dated business, so a write of them is not checked. Only `prepare` of the connection is used, so
 * the open database engine-kit's `createEngineDataHost({ beforeWrite })` gives is taken as it is.
 */
const createPeriodLockGuard = (
  db: Pick<SqlConnection, "prepare">,
  { tables, texts }: PeriodLockGuardOptions
): ((event: WriteEvent) => void) => {
  if (typeof tables !== "object" || tables === null)
    throw new TypeError(
      "createPeriodLockGuard: tables maps each dated table to its day column"
    );
  const columns = new Map<string, readonly string[]>();
  for (const [table, value] of Object.entries(tables)) {
    const list = typeof value === "string" ? [value] : value;
    if (
      !NAME.test(table) ||
      !Array.isArray(list) ||
      list.length === 0 ||
      !list.every((column) => typeof column === "string" && NAME.test(column))
    )
      throw new TypeError(
        `createPeriodLockGuard: ${table} needs its day column (or a list of them) as snake_case names`
      );
    columns.set(table, Object.freeze([...list]));
  }
  const words = mergeTexts(ACCESS_TEXTS, texts).periods;
  // Prepared on the first checked write: the guard is made before the data context, and the
  // module's tables may be migrated after it.
  let statement: SqlStatement | undefined;
  const lockedThrough = (domain: string): string | null => {
    statement ??= db.prepare(
      "SELECT max(locked_through) AS through FROM access_period_lock WHERE deleted_at IS NULL AND domain IN ('*', ?)"
    );
    return (statement.get(domain) as { through: string | null }).through;
  };
  return (event) => {
    if (event.op === "local" || event.op === "link") return;
    const dated = columns.get(event.table.name);
    if (dated === undefined) return;
    const days = dated
      .flatMap((column) => [event.row[column], event.previous?.[column]])
      .filter(isLockDate);
    if (days.length === 0) return;
    const through = lockedThrough(event.table.prefix.slice(0, -1));
    if (through === null) return;
    const earliest = days.reduce((first, day) => (day < first ? day : first));
    if (earliest > through) return;
    throw new AccessError(
      fillText(words.locked, {
        date: readable(earliest),
        through: readable(through),
      }),
      "PERIOD_LOCKED",
      {
        details: {
          table: event.table.name,
          date: earliest,
          lockedThrough: through,
        },
      }
    );
  };
};

export type { PeriodLockGuardOptions };
export { createPeriodLockGuard };
