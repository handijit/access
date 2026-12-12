import { fillText } from "@handijitcom/app-kit";
import { Page, VirtualTable } from "@handijitcom/app-kit/react";
import type { Column } from "@handijitcom/app-kit/react";
import type { Role, User } from "@handijitcom/access";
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
import { RecoveryKeyDialog } from "../recovery/recovery-key-dialog";
import { UserDialog } from "./user-dialog";

/** Props of `UsersScreen`. */
type UsersScreenProps = { testId?: string };

type Loaded = { users: User[]; roles: Role[] };

/**
 * The users of the program: name, code, role, status, last sign-in and whether the user has a
 * PIN or password on this computer; a user's window with their scopes, removal and an
 * administrator's recovery key. For a holder of `access.users`.
 */
const UsersScreen = ({ testId }: UsersScreenProps): ReactElement => {
  const { client, texts, dateTime } = useAccess();
  const words = texts.users;
  const load = useLoad(
    async (): Promise<Loaded> => {
      const [users, roles] = await Promise.all([
        client.users.list(),
        client.roles.list(),
      ]);
      return { users, roles };
    },
    "users",
    texts.common.loadFailed
  );
  const [editing, setEditing] = useState<User | "new" | null>(null);
  const [removing, setRemoving] = useState<User | null>(null);
  const [keyFor, setKeyFor] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);

  const columns: Column<User>[] = [
    {
      key: "name",
      label: words.name,
      width: "minmax(180px, 2fr)",
      render: (user) => (
        <span className="hd-access-cell">
          <span>{user.name}</span>
          <span className="hd-access-muted">{user.code}</span>
        </span>
      ),
    },
    {
      key: "role",
      label: words.role,
      width: "minmax(140px, 1fr)",
      render: (user) => user.roleName,
    },
    {
      key: "status",
      label: words.status,
      width: "120px",
      render: (user) =>
        user.status === "active" ? (
          <Badge tone="info">{texts.common.active}</Badge>
        ) : (
          <Badge>{texts.common.passive}</Badge>
        ),
    },
    {
      key: "secret",
      label: words.secret,
      width: "minmax(160px, 1fr)",
      render: (user) =>
        user.hasSecret ? (
          texts.common.yes
        ) : (
          <span className="hd-access-muted">{words.noSecret}</span>
        ),
    },
    {
      key: "lastSignIn",
      label: words.lastSignIn,
      width: "160px",
      render: (user) =>
        user.lastSignInAt === null
          ? texts.common.none
          : dateTime(user.lastSignInAt),
    },
  ];

  const remove = async (user: User): Promise<void> => {
    try {
      await client.users.remove(user.id, user.version);
      setRemoving(null);
      setEditing(null);
      load.reload();
    } catch (caught) {
      setRemoving(null);
      setError(messageOf(caught, texts.common.failed));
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
      <VirtualTable<User>
        label={words.title}
        columns={columns}
        rows={load.data?.users ?? []}
        rowKey={(user) => user.id}
        isLoading={load.isLoading && load.data === null}
        error={load.data === null ? load.error : null}
        onRetry={load.reload}
        empty={{ title: words.empty }}
        rowTone={(user) => (user.status === "active" ? null : "muted")}
        onOpen={(user) => setEditing(user)}
      />
      {editing !== null && (
        <UserDialog
          user={editing === "new" ? null : editing}
          roles={load.data?.roles ?? []}
          onSaved={() => {
            setEditing(null);
            load.reload();
          }}
          onRemove={setRemoving}
          onRecoveryKey={setKeyFor}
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
      {keyFor !== null && (
        <RecoveryKeyDialog
          userId={keyFor.id}
          hasKey={keyFor.hasRecoveryKey}
          onCreated={load.reload}
          onClose={() => setKeyFor(null)}
        />
      )}
    </Page>
  );
};

export type { UsersScreenProps };
export { UsersScreen };
