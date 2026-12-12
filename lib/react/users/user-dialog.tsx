import type { Role, SecretKind, User, UserStatus } from "@handijitcom/access";
import {
  Alert,
  Button,
  Field,
  Input,
  Modal,
  PasswordInput,
  Select,
  UIVariant,
} from "@handijitcom/ui";
import type { FormEvent, ReactElement } from "react";
import { useId, useRef, useState } from "react";

import { useAccess } from "../provider/access-provider";
import { messageOf } from "../provider/use-load";
import { ScopeEditor } from "./scope-editor";

/** Props of `UserDialog`. */
type UserDialogProps = {
  /** The user to change; null for a new one. */
  user: User | null;
  roles: readonly Role[];
  onSaved: (user: User) => void;
  /** Asks to remove the user (the screen confirms). */
  onRemove?: (user: User) => void;
  /** Opens the recovery key of an administrator. */
  onRecoveryKey?: (user: User) => void;
  onClose: () => void;
};

/** A user's name, code, role, PIN or password, status and scopes, in one window. */
const UserDialog = ({
  user,
  roles,
  onSaved,
  onRemove,
  onRecoveryKey,
  onClose,
}: UserDialogProps): ReactElement => {
  const { client, dimensions, texts } = useAccess();
  const words = texts.users;
  const formId = useId();
  const [name, setName] = useState(user?.name ?? "");
  const [code, setCode] = useState(user?.code ?? "");
  const [roleId, setRoleId] = useState<string | null>(
    user?.roleId ?? roles[0]?.id ?? null
  );
  const [secretKind, setSecretKind] = useState<SecretKind>(
    user?.secretKind ?? "pin"
  );
  const [secret, setSecret] = useState("");
  const [status, setStatus] = useState<UserStatus>(user?.status ?? "active");
  const [scopes, setScopes] = useState<Record<string, string[]>>(
    user?.scopes ?? {}
  );
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  // The user as last saved here: when the scopes fail after a save, the next try changes that
  // user instead of adding the same one again (refused as a code already taken).
  const saved = useRef<User | null>(user);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setIsBusy(true);
    setError(null);
    try {
      const target = saved.current;
      const written = await client.users.save({
        ...(target === null ? {} : { id: target.id, version: target.version }),
        name,
        code,
        roleId: roleId ?? "",
        secretKind,
        secret: secret === "" ? null : secret,
        status,
      });
      saved.current = written;
      if (dimensions.keys.length > 0)
        await client.users.setScopes(
          written.id,
          Object.entries(scopes).flatMap(([dimension, ids]) =>
            ids.map((valueId) => ({ dimension, valueId }))
          )
        );
      onSaved(written);
    } catch (caught) {
      setError(messageOf(caught, texts.common.failed));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Modal
      isOpen
      size="lg"
      closeLabel={texts.common.close}
      onClose={onClose}
      title={user === null ? words.addTitle : words.editTitle}
      footer={
        <>
          {user !== null && onRemove !== undefined && (
            <Button
              type="button"
              variant={UIVariant.DANGER}
              onClick={() => onRemove(user)}
            >
              {texts.common.remove}
            </Button>
          )}
          {user?.isAdmin === true && onRecoveryKey !== undefined && (
            <Button
              type="button"
              variant={UIVariant.SECONDARY}
              onClick={() => onRecoveryKey(user)}
            >
              {words.recoveryKey}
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
        <div className="hd-access-form__row">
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
          <Field
            label={words.code}
            isRequired
            requiredLabel={texts.common.required}
          >
            {(props) => (
              <Input
                {...props}
                isTechnical
                maxLength={12}
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            )}
          </Field>
        </div>
        <div className="hd-access-form__row">
          <Select
            label={words.role}
            value={roleId}
            options={roles.map((role) => ({
              value: role.id,
              label: role.name,
            }))}
            onChange={setRoleId}
          />
          <Select
            label={words.status}
            value={status}
            options={[
              { value: "active", label: texts.common.active },
              { value: "passive", label: texts.common.passive },
            ]}
            onChange={setStatus}
          />
        </div>
        <div className="hd-access-form__row">
          <Select
            label={words.secretKind}
            value={secretKind}
            options={[
              { value: "pin", label: texts.lock.secretPin },
              { value: "password", label: texts.lock.secretPassword },
            ]}
            onChange={setSecretKind}
          />
          <Field
            label={words.secret}
            isRequired={user === null}
            requiredLabel={texts.common.required}
            {...(user === null ? {} : { hint: words.secretKeep })}
          >
            {(props) => (
              <PasswordInput
                {...props}
                showLabel={texts.common.showSecret}
                hideLabel={texts.common.hideSecret}
                autoComplete="new-password"
                value={secret}
                onChange={(event) => setSecret(event.target.value)}
              />
            )}
          </Field>
        </div>
        {dimensions.keys.length > 0 && (
          <section className="hd-access-form">
            <h3 className="hd-access-heading">{words.scopes}</h3>
            <p className="hd-access-muted">{words.scopesHint}</p>
            <ScopeEditor value={scopes} onChange={setScopes} />
          </section>
        )}
      </form>
    </Modal>
  );
};

export type { UserDialogProps };
export { UserDialog };
