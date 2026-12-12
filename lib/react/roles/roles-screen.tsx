import { fillText } from "@handijitcom/app-kit";
import { Page, VirtualTable } from "@handijitcom/app-kit/react";
import type { Column } from "@handijitcom/app-kit/react";
import type { Role } from "@handijitcom/access";
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  UIVariant,
} from "@handijitcom/ui";
import type { ReactElement } from "react";
import { useState } from "react";

import { useAccess } from "../provider/access-provider";
import { messageOf, useLoad } from "../provider/use-load";
import { RoleDialog } from "./role-dialog";

/** Props of `RolesScreen`. */
type RolesScreenProps = { testId?: string };

/**
 * The roles of the program: the administrator, the program's ready roles and the users' own,
 * each with its permissions and the dimensions it limits to the user's own records. For a
 * holder of `access.users`.
 */
const RolesScreen = ({ testId }: RolesScreenProps): ReactElement => {
  const { client, texts, dimensions } = useAccess();
  const words = texts.roles;
  const load = useLoad(
    () => client.roles.list(),
    "roles",
    texts.common.loadFailed
  );
  const [editing, setEditing] = useState<Role | "new" | null>(null);
  const [removing, setRemoving] = useState<Role | null>(null);
  const [error, setError] = useState<string | null>(null);

  const columns: Column<Role>[] = [
    {
      key: "name",
      label: words.name,
      width: "minmax(180px, 1.5fr)",
      render: (role) => (
        <span className="hd-access-cell">
          <span>{role.name}</span>
          <span className="hd-access-muted">{role.description}</span>
        </span>
      ),
    },
    {
      key: "permissions",
      label: words.permissions,
      width: "minmax(180px, 2fr)",
      render: (role) =>
        role.isAdmin ? (
          <Badge tone="info">{words.admin}</Badge>
        ) : (
          String(role.permissions.length)
        ),
    },
    {
      key: "limited",
      label: words.limited,
      width: "minmax(160px, 1fr)",
      render: (role) =>
        role.limitedDimensions.length === 0
          ? texts.common.none
          : role.limitedDimensions
              .map((key) => dimensions.label(key))
              .join(", "),
    },
    {
      key: "users",
      label: words.users,
      width: "100px",
      align: "end",
      render: (role) => String(role.userCount),
    },
  ];

  const remove = async (role: Role): Promise<void> => {
    try {
      await client.roles.remove(role.id, role.version);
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
      <VirtualTable<Role>
        label={words.title}
        columns={columns}
        rows={load.data ?? []}
        rowKey={(role) => role.id}
        isLoading={load.isLoading && load.data === null}
        error={load.data === null ? load.error : null}
        onRetry={load.reload}
        empty={{ title: words.empty }}
        onOpen={(role) => setEditing(role)}
      />
      {editing !== null && (
        <RoleDialog
          role={editing === "new" ? null : editing}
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

export type { RolesScreenProps };
export { RolesScreen };
