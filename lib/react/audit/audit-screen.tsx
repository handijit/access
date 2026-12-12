import { fillText } from "@handijitcom/app-kit";
import { Page, VirtualTable } from "@handijitcom/app-kit/react";
import type { Column } from "@handijitcom/app-kit/react";
import type {
  AuditCheck,
  AuditEntry,
  AuditFilter,
  Role,
  User,
} from "@handijitcom/access";
import {
  Alert,
  Button,
  DateField,
  Field,
  Select,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useRef, useState } from "react";

import { useAccess } from "../provider/access-provider";
import { dayStart } from "../provider/day-span";
import { messageOf, useLoad } from "../provider/use-load";

/** Props of `AuditScreen`. */
type AuditScreenProps = { testId?: string };

/** Rows fetched per page. */
const PAGE = 200;

type Loaded = {
  rows: AuditEntry[];
  more: boolean;
  users: User[];
  roles: Role[];
  tables: string[];
};

/**
 * The audit trail (Denetim) from data's journal: who changed what and when, newest first,
 * filtered by user, role, table and days in the company's time zone, a page at a time, with
 * the check of the journal's chain. For a holder of `access.audit`.
 */
const AuditScreen = ({ testId }: AuditScreenProps): ReactElement => {
  const { client, texts, dateTime, timeZone, tableLabel, eventLabel } =
    useAccess();
  const words = texts.audit;
  const [userId, setUserId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [table, setTable] = useState("");
  const [from, setFrom] = useState("");
  const [through, setThrough] = useState("");
  const [extra, setExtra] = useState<{
    rows: AuditEntry[];
    more: boolean;
  } | null>(null);
  const [check, setCheck] = useState<AuditCheck | "busy" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filter = (): AuditFilter => {
    const start = dayStart(from, timeZone);
    const end = dayStart(through, timeZone, true);
    return {
      limit: PAGE,
      ...(userId === "" ? {} : { userId }),
      ...(roleId === "" ? {} : { roleId }),
      ...(table === "" ? {} : { table }),
      ...(start === null ? {} : { from: start }),
      ...(end === null ? {} : { until: end }),
    };
  };
  const key = [userId, roleId, table, from, through].join("|");
  const load = useLoad(
    async (): Promise<Loaded> => {
      const [page, users, roles, tables] = await Promise.all([
        client.audit.list(filter()),
        client.users.list(),
        client.roles.list(),
        client.audit.tables(),
      ]);
      return { ...page, users, roles, tables };
    },
    key,
    texts.common.loadFailed
  );
  const rows = [...(load.data?.rows ?? []), ...(extra?.rows ?? [])];
  const hasMore = extra?.more ?? load.data?.more ?? false;

  const change = (set: (value: string) => void) => (value: string) => {
    setExtra(null);
    set(value);
  };

  const isFetching = useRef(false);
  const more = async (): Promise<void> => {
    // The table asks only while more rows follow, so the list is never empty here.
    const last = rows[rows.length - 1] as AuditEntry;
    if (isFetching.current) return;
    isFetching.current = true;
    try {
      const page = await client.audit.list({ ...filter(), before: last.seq });
      setExtra((current) => ({
        rows: [...(current?.rows ?? []), ...page.rows],
        more: page.more,
      }));
    } catch (caught) {
      setError(messageOf(caught, texts.common.failed));
    } finally {
      isFetching.current = false;
    }
  };

  const verify = async (): Promise<void> => {
    setCheck("busy");
    try {
      setCheck(await client.audit.verify());
    } catch (caught) {
      setCheck(null);
      setError(messageOf(caught, texts.common.failed));
    }
  };

  const columns: Column<AuditEntry>[] = [
    {
      key: "at",
      label: words.at,
      width: "160px",
      render: (entry) => dateTime(entry.at),
    },
    {
      key: "user",
      label: words.user,
      width: "minmax(140px, 1fr)",
      render: (entry) => entry.actorName ?? words.nobody,
    },
    {
      key: "action",
      label: words.action,
      width: "minmax(140px, 1fr)",
      render: (entry) =>
        entry.event === null ? words.ops[entry.op] : eventLabel(entry.event),
    },
    {
      key: "table",
      label: words.table,
      width: "minmax(140px, 1fr)",
      render: (entry) => tableLabel(entry.table),
    },
    {
      key: "details",
      label: words.details,
      width: "minmax(200px, 2fr)",
      render: (entry) =>
        Object.keys(entry.changes)
          .filter((name) => name !== "event")
          .join(", "),
    },
  ];
  const all = { value: "", label: texts.common.all };

  return (
    <Page
      title={words.title}
      testId={testId}
      actions={
        <Button
          type="button"
          variant={UIVariant.SECONDARY}
          isLoading={check === "busy"}
          onClick={() => {
            void verify();
          }}
        >
          {words.verify}
        </Button>
      }
      toolbar={
        <div className="hd-access-filters">
          <Select
            label={words.user}
            size="sm"
            value={userId}
            options={[
              all,
              ...(load.data?.users ?? []).map((user) => ({
                value: user.id,
                label: user.name,
              })),
            ]}
            onChange={change(setUserId)}
          />
          <Select
            label={words.role}
            size="sm"
            value={roleId}
            options={[
              all,
              ...(load.data?.roles ?? []).map((role) => ({
                value: role.id,
                label: role.name,
              })),
            ]}
            onChange={change(setRoleId)}
          />
          <Select
            label={words.table}
            size="sm"
            value={table}
            options={[
              all,
              ...(load.data?.tables ?? []).map((name) => ({
                value: name,
                label: tableLabel(name),
              })),
            ]}
            onChange={change(setTable)}
          />
          <Field label={words.from}>
            {(props) => (
              <DateField
                {...props}
                size="sm"
                value={from}
                onChange={(event) => change(setFrom)(event.target.value)}
              />
            )}
          </Field>
          <Field label={words.through}>
            {(props) => (
              <DateField
                {...props}
                size="sm"
                value={through}
                onChange={(event) => change(setThrough)(event.target.value)}
              />
            )}
          </Field>
        </div>
      }
    >
      {error !== null && <Alert tone="danger">{error}</Alert>}
      {check !== null && check !== "busy" && (
        <Alert tone={check.ok ? "success" : "danger"}>
          {check.ok
            ? fillText(words.intact, { count: check.count })
            : fillText(words.broken, { seq: check.seq })}
        </Alert>
      )}
      <VirtualTable<AuditEntry>
        label={words.title}
        columns={columns}
        rows={rows}
        rowKey={(entry) => entry.seq}
        hasMore={hasMore}
        isLoading={load.isLoading && load.data === null}
        error={load.data === null ? load.error : null}
        onRetry={load.reload}
        empty={{ title: words.empty }}
        onEndReached={() => {
          void more();
        }}
        footer={
          hasMore && (
            <Button
              type="button"
              size={UISize.SMALL}
              variant={UIVariant.GHOST}
              onClick={() => {
                void more();
              }}
            >
              {words.more}
            </Button>
          )
        }
      />
    </Page>
  );
};

export type { AuditScreenProps };
export { AuditScreen };
