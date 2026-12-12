import { fillText } from "@handijitcom/app-kit";
import { Page, VirtualTable } from "@handijitcom/app-kit/react";
import type { Column } from "@handijitcom/app-kit/react";
import { ACCESS_UNIT_TYPE } from "@handijitcom/access";
import type { Unit, UserStatus } from "@handijitcom/access";
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  Field,
  Input,
  Modal,
  Select,
  UIVariant,
} from "@handijitcom/ui";
import type { FormEvent, ReactElement } from "react";
import { useId, useState } from "react";

import { useAccess } from "../provider/access-provider";
import { messageOf, useLoad } from "../provider/use-load";

/** Props of `UnitsScreen`. */
type UnitsScreenProps = { testId?: string };

/** A unit's name and status in a window; its kind is the screen's. */
const UnitDialog = ({
  unit,
  kind,
  kindLabel,
  onSaved,
  onRemove,
  onClose,
}: {
  unit: Unit | null;
  kind: string;
  /** The kind's label as declared ("Şube"), at the start of the edit title. */
  kindLabel: string;
  onSaved: () => void;
  onRemove: (unit: Unit) => void;
  onClose: () => void;
}): ReactElement => {
  const { client, texts } = useAccess();
  const words = texts.units;
  const formId = useId();
  const [name, setName] = useState(unit?.name ?? "");
  const [status, setStatus] = useState<UserStatus>(unit?.status ?? "active");
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setIsBusy(true);
    setError(null);
    try {
      await client.units.save({
        ...(unit === null ? {} : { id: unit.id, version: unit.version }),
        kind,
        name,
        status,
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
      title={
        unit === null
          ? fillText(words.addTitle, {
              kind: kindLabel.toLocaleLowerCase("tr-TR"),
            })
          : fillText(words.editTitle, { kind: kindLabel })
      }
      footer={
        <>
          {unit !== null && (
            <Button
              type="button"
              variant={UIVariant.DANGER}
              onClick={() => onRemove(unit)}
            >
              {texts.common.remove}
            </Button>
          )}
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
        <Field
          label={words.name}
          isRequired
          requiredLabel={texts.common.required}
        >
          {(props) => (
            <Input
              {...props}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <Select
          label={words.status}
          value={status}
          options={[
            { value: "active", label: texts.common.active },
            { value: "passive", label: texts.common.passive },
          ]}
          onChange={setStatus}
        />
      </form>
    </Modal>
  );
};

/**
 * The units that are only scopes (branches, sales channels), one kind at a
 * time: name, status and how many users are limited to each. For a holder of `access.users`.
 */
const UnitsScreen = ({ testId }: UnitsScreenProps): ReactElement => {
  const { client, texts, dimensions } = useAccess();
  const words = texts.units;
  const kinds = dimensions
    .list()
    .filter((dimension) => dimension.valueType === ACCESS_UNIT_TYPE);
  const [kind, setKind] = useState<string | null>(kinds[0]?.key ?? null);
  const load = useLoad(
    () => (kind === null ? Promise.resolve([]) : client.units.list(kind)),
    kind ?? "",
    texts.common.loadFailed
  );
  const [editing, setEditing] = useState<Unit | "new" | null>(null);
  const [removing, setRemoving] = useState<Unit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const kindLabel = kind === null ? "" : dimensions.label(kind);

  const columns: Column<Unit>[] = [
    {
      key: "name",
      label: words.name,
      width: "minmax(200px, 2fr)",
      render: (unit) => unit.name,
    },
    {
      key: "status",
      label: words.status,
      width: "120px",
      render: (unit) =>
        unit.status === "active" ? (
          <Badge tone="info">{texts.common.active}</Badge>
        ) : (
          <Badge>{texts.common.passive}</Badge>
        ),
    },
    {
      key: "users",
      label: words.users,
      width: "160px",
      align: "end",
      render: (unit) => String(unit.userCount),
    },
  ];

  const remove = async (unit: Unit): Promise<void> => {
    try {
      await client.units.remove(unit.id, unit.version);
      setEditing(null);
      load.reload();
    } catch (caught) {
      setError(messageOf(caught, texts.common.failed));
    } finally {
      setRemoving(null);
    }
  };

  return (
    <Page
      title={words.title}
      testId={testId}
      actions={
        kind !== null && (
          <Button
            type="button"
            variant={UIVariant.PRIMARY}
            onClick={() => setEditing("new")}
          >
            {fillText(words.add, {
              kind: kindLabel.toLocaleLowerCase("tr-TR"),
            })}
          </Button>
        )
      }
      toolbar={
        kinds.length > 1 && (
          <Select
            label={words.kind}
            size="sm"
            value={kind}
            options={kinds.map((each) => ({
              value: each.key,
              label: each.label,
            }))}
            onChange={setKind}
          />
        )
      }
    >
      {error !== null && <Alert tone="danger">{error}</Alert>}
      {kind === null ? (
        <Alert tone="info">{words.noKinds}</Alert>
      ) : (
        <VirtualTable<Unit>
          label={words.title}
          columns={columns}
          rows={load.data ?? []}
          rowKey={(unit) => unit.id}
          isLoading={load.isLoading && load.data === null}
          error={load.data === null ? load.error : null}
          onRetry={load.reload}
          empty={{ title: words.empty }}
          rowTone={(unit) => (unit.status === "active" ? null : "muted")}
          onOpen={(unit) => setEditing(unit)}
        />
      )}
      {editing !== null && kind !== null && (
        <UnitDialog
          unit={editing === "new" ? null : editing}
          kind={kind}
          kindLabel={kindLabel}
          onSaved={() => {
            setEditing(null);
            load.reload();
          }}
          onRemove={setRemoving}
          onClose={() => setEditing(null)}
        />
      )}
      {removing !== null && (
        <ConfirmDialog
          isOpen
          kind="destructive"
          title={words.removeTitle}
          description={fillText(words.removeText, { name: removing.name })}
          confirmLabel={texts.common.remove}
          cancelLabel={texts.common.cancel}
          closeLabel={texts.common.close}
          onClose={() => setRemoving(null)}
          onConfirm={() => remove(removing)}
        />
      )}
    </Page>
  );
};

export type { UnitsScreenProps };
export { UnitsScreen };
