import { fillText } from "@handijitcom/app-kit";
import { Page, VirtualTable } from "@handijitcom/app-kit/react";
import type { Column } from "@handijitcom/app-kit/react";
import { ALL_DOMAINS } from "@handijitcom/access";
import type { PeriodLockRecord } from "@handijitcom/access";
import {
  Alert,
  Button,
  ConfirmDialog,
  DateField,
  Field,
  Modal,
  Select,
  Textarea,
  UISize,
  UIVariant,
} from "@handijitcom/ui";
import type { FormEvent, ReactElement } from "react";
import { useId, useState } from "react";

import { useAccess } from "../provider/access-provider";
import { messageOf, useLoad } from "../provider/use-load";

/** Props of `PeriodLockScreen`. */
type PeriodLockScreenProps = { testId?: string };

/** A lock in a window: a new one with its domain, or the move of an existing one. */
const LockDialog = ({
  lock,
  domains,
  onSaved,
  onClose,
}: {
  lock: PeriodLockRecord | null;
  domains: readonly { value: string; label: string }[];
  onSaved: () => void;
  onClose: () => void;
}): ReactElement => {
  const { client, texts } = useAccess();
  const words = texts.periods;
  const formId = useId();
  const [domain, setDomain] = useState<string>(lock?.domain ?? ALL_DOMAINS);
  const [through, setThrough] = useState(lock?.lockedThrough ?? "");
  const [reason, setReason] = useState(lock?.reason ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setIsBusy(true);
    setError(null);
    try {
      await client.periods.lock({
        domain,
        through,
        reason,
        ...(lock === null ? {} : { version: lock.version }),
      });
      onSaved();
    } catch (caught) {
      setError(messageOf(caught, texts.common.failed));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Modal
      isOpen
      closeLabel={texts.common.close}
      onClose={onClose}
      title={lock === null ? words.addTitle : words.editTitle}
      footer={
        <>
          <Button type="button" variant={UIVariant.SECONDARY} onClick={onClose}>
            {texts.common.cancel}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant={UIVariant.PRIMARY}
            isLoading={isBusy}
          >
            {texts.common.save}
          </Button>
        </>
      }
    >
      <form
        noValidate
        id={formId}
        className="hd-access-form"
        onSubmit={(event) => {
          void submit(event);
        }}
      >
        {error !== null && <Alert tone="danger">{error}</Alert>}
        <Select
          label={words.domain}
          value={domain}
          isDisabled={lock !== null}
          options={[...domains]}
          onChange={setDomain}
        />
        <Field
          label={words.through}
          isRequired
          requiredLabel={texts.common.required}
        >
          {(props) => (
            <DateField
              {...props}
              value={through}
              onChange={(event) => setThrough(event.target.value)}
            />
          )}
        </Field>
        <Field label={words.reason}>
          {(props) => (
            <Textarea
              {...props}
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          )}
        </Field>
      </form>
    </Modal>
  );
};

/**
 * The period locks (data contract §9.4): per domain the last closed day, its reason and when it
 * last changed; lock, move or lift. For a holder of `access.period-lock`.
 */
const PeriodLockScreen = ({ testId }: PeriodLockScreenProps): ReactElement => {
  const { client, texts, domains, day, dateTime } = useAccess();
  const words = texts.periods;
  const load = useLoad(
    () => client.periods.list(),
    "periods",
    texts.common.loadFailed
  );
  const [editing, setEditing] = useState<PeriodLockRecord | "new" | null>(null);
  const [lifting, setLifting] = useState<PeriodLockRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const choices = [
    { value: ALL_DOMAINS, label: words.allDomains },
    ...domains.filter((each) => each.value !== ALL_DOMAINS),
  ];
  const domainLabel = (domain: string): string =>
    choices.find((each) => each.value === domain)?.label ?? domain;

  const columns: Column<PeriodLockRecord>[] = [
    {
      key: "domain",
      label: words.domain,
      width: "minmax(160px, 1fr)",
      render: (lock) => domainLabel(lock.domain),
    },
    {
      key: "through",
      label: words.through,
      width: "140px",
      render: (lock) => day(lock.lockedThrough),
    },
    {
      key: "reason",
      label: words.reason,
      width: "minmax(200px, 2fr)",
      render: (lock) => (lock.reason === "" ? texts.common.none : lock.reason),
    },
    {
      key: "updated",
      label: words.updated,
      width: "160px",
      render: (lock) => dateTime(lock.updatedAt),
    },
    {
      key: "unlock",
      label: words.unlock,
      width: "140px",
      align: "end",
      render: (lock) => (
        <Button
          type="button"
          size={UISize.SMALL}
          variant={UIVariant.SECONDARY}
          onClick={() => setLifting(lock)}
        >
          {words.unlock}
        </Button>
      ),
    },
  ];

  const lift = async (lock: PeriodLockRecord): Promise<void> => {
    try {
      await client.periods.unlock(lock.domain, lock.version);
      load.reload();
    } catch (caught) {
      setError(messageOf(caught, texts.common.failed));
    } finally {
      setLifting(null);
    }
  };

  return (
    <Page
      title={words.title}
      testId={testId}
      actions={
        <Button
          type="button"
          variant={UIVariant.PRIMARY}
          onClick={() => setEditing("new")}
        >
          {words.add}
        </Button>
      }
    >
      {error !== null && <Alert tone="danger">{error}</Alert>}
      <VirtualTable<PeriodLockRecord>
        label={words.title}
        columns={columns}
        rows={load.data ?? []}
        rowKey={(lock) => lock.id}
        isLoading={load.isLoading && load.data === null}
        error={load.data === null ? load.error : null}
        onRetry={load.reload}
        empty={{ title: words.empty }}
        onOpen={(lock) => setEditing(lock)}
      />
      {editing !== null && (
        <LockDialog
          lock={editing === "new" ? null : editing}
          domains={choices}
          onSaved={() => {
            setEditing(null);
            load.reload();
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {lifting !== null && (
        <ConfirmDialog
          isOpen
          kind="warning"
          title={words.unlockTitle}
          description={fillText(words.unlockText, {
            domain: domainLabel(lifting.domain),
            through: day(lifting.lockedThrough),
          })}
          confirmLabel={words.unlock}
          cancelLabel={texts.common.cancel}
          closeLabel={texts.common.close}
          onClose={() => setLifting(null)}
          onConfirm={() => lift(lifting)}
        />
      )}
    </Page>
  );
};

export type { PeriodLockScreenProps };
export { PeriodLockScreen };
