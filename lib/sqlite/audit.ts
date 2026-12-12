import { isInstant } from "@handijitcom/data";
import type { JsonValue } from "@handijitcom/data";
import type {
  DataContext,
  JournalOp,
  SqlValue,
} from "@handijitcom/data/sqlite";

import type { StoreContext } from "./context";
import type { AuditEntry, AuditFilter } from "@handijitcom/access";

import type { AuditApi } from "./store-types";

const TABLE = /^[a-z][a-z0-9_]{0,62}$/;
const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 500;

type JournalRow = {
  seq: number;
  at: string;
  actor_user_id: string | null;
  actor_name: string | null;
  table_name: string;
  row_id: string;
  op: JournalOp;
  changes: string;
  reason: string | null;
};

const parseChanges = (json: string): Record<string, JsonValue> => {
  try {
    const parsed: unknown = JSON.parse(json);
    return typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? (parsed as Record<string, JsonValue>)
      : {};
  } catch {
    return {};
  }
};

const toEntry = (row: JournalRow): AuditEntry => {
  const changes = parseChanges(row.changes);
  return {
    seq: row.seq,
    at: row.at,
    actorUserId: row.actor_user_id,
    actorName: row.actor_name,
    table: row.table_name,
    rowId: row.row_id,
    op: row.op,
    event:
      row.op === "event" && typeof changes.event === "string"
        ? changes.event
        : null,
    changes,
    reason: row.reason,
  };
};

/**
 * The audit screen's reading of data's journal (the screen is access's, the
 * journal data's): newest first, filtered by who wrote (a user, or the users of a role now), the
 * table and a span of time, a page at a time. It only reads; the chain's check is data's own.
 */
const createAudit = (ctx: StoreContext, data: DataContext): AuditApi => {
  const list = (filter: AuditFilter = {}) => {
    const { userId, roleId, table, from, until, before } = filter;
    const limit = filter.limit ?? DEFAULT_LIMIT;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_LIMIT)
      throw new TypeError(
        `audit.list: limit is a whole number from 1 to ${String(MAX_LIMIT)}`
      );
    const conditions: string[] = [];
    const params: SqlValue[] = [];
    const add = (condition: string, value: SqlValue): void => {
      conditions.push(condition);
      params.push(value);
    };
    if (userId !== undefined) add("j.actor_user_id = ?", userId);
    if (roleId !== undefined)
      add(
        "j.actor_user_id IN (SELECT id FROM access_user WHERE role_id = ?)",
        roleId
      );
    if (table !== undefined) {
      if (!TABLE.test(table))
        throw new TypeError(
          `audit.list: table is a snake_case name, received ${JSON.stringify(table)}`
        );
      add("j.table_name = ?", table);
    }
    for (const [name, value] of [
      ["from", from],
      ["until", until],
    ] as const)
      if (value !== undefined && !isInstant(value))
        throw new TypeError(
          `audit.list: ${name} is an ISO 8601 instant, received ${JSON.stringify(value)}`
        );
    if (from !== undefined) add("j.at >= ?", from);
    if (until !== undefined) add("j.at < ?", until);
    if (before !== undefined) {
      if (!Number.isSafeInteger(before))
        throw new TypeError("audit.list: before is a journal seq");
      add("j.seq < ?", before);
    }
    const rows = ctx.all<JournalRow>(
      `SELECT j.seq, j.at, j.actor_user_id, u.name AS actor_name, j.table_name, j.row_id, j.op, j.changes, j.reason
       FROM data_journal j LEFT JOIN access_user u ON u.id = j.actor_user_id
       ${conditions.length === 0 ? "" : `WHERE ${conditions.join(" AND ")}`}
       ORDER BY j.seq DESC LIMIT ?`,
      ...params,
      limit + 1
    );
    return {
      rows: rows.slice(0, limit).map(toEntry),
      more: rows.length > limit,
    };
  };

  return {
    list,
    tables: () =>
      ctx
        .all<{
          table_name: string;
        }>("SELECT DISTINCT table_name FROM data_journal ORDER BY table_name")
        .map((row) => row.table_name),
    verify: () => data.journal.verify(),
  };
};

export { createAudit };
