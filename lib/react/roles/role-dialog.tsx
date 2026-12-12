import type { Role } from "@handijitcom/access";
import {
  Alert,
  Button,
  Checkbox,
  Field,
  Input,
  Modal,
  Textarea,
  UIVariant,
} from "@handijitcom/ui";
import type { FormEvent, ReactElement } from "react";
import { useId, useState } from "react";

import { useAccess } from "../provider/access-provider";
import { messageOf } from "../provider/use-load";

/** Props of `RoleDialog`. */
type RoleDialogProps = {
  /** The role to change; null for a new one. */
  role: Role | null;
  onSaved: (role: Role) => void;
  /** Asks to remove the role (the screen confirms); never offered for a built-in role. */
  onRemove?: (role: Role) => void;
  onClose: () => void;
};

const toggled = (
  list: readonly string[],
  key: string,
  isOn: boolean
): string[] =>
  isOn ? [...new Set([...list, key])] : list.filter((each) => each !== key);

/**
 * A role's name, description, permissions by group, and the dimensions its users reach only
 * their own records of. The administrator role holds every permission and is shown read-only.
 */
const RoleDialog = ({
  role,
  onSaved,
  onRemove,
  onClose,
}: RoleDialogProps): ReactElement => {
  const { client, permissions, dimensions, texts } = useAccess();
  const words = texts.roles;
  const formId = useId();
  const isAdmin = role?.isAdmin === true;
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [granted, setGranted] = useState<string[]>(role?.permissions ?? []);
  const [limited, setLimited] = useState<string[]>(
    role?.limitedDimensions ?? []
  );
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setIsBusy(true);
    setError(null);
    try {
      onSaved(
        await client.roles.save({
          ...(role === null ? {} : { id: role.id, version: role.version }),
          name,
          description,
          permissions: granted,
          limitedDimensions: limited,
        })
      );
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
      title={role === null ? words.addTitle : words.editTitle}
      {...(isAdmin ? { description: words.admin } : {})}
      footer={
        <>
          {role !== null && role.builtin === null && onRemove !== undefined && (
            <Button
              type="button"
              variant={UIVariant.DANGER}
              onClick={() => onRemove(role)}
            >
              {texts.common.remove}
            </Button>
          )}
          <Button type="button" variant={UIVariant.SECONDARY} onClick={onClose}>
            {isAdmin ? texts.common.close : texts.common.cancel}
          </Button>
          {!isAdmin && (
            <Button
              type="submit"
              form={formId}
              variant={UIVariant.PRIMARY}
              isLoading={isBusy}
            >
              {texts.common.save}
            </Button>
          )}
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
              readOnly={isAdmin}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <Field label={words.description}>
          {(props) => (
            <Textarea
              {...props}
              rows={2}
              readOnly={isAdmin}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          )}
        </Field>
        <h3 className="hd-access-heading">{words.permissions}</h3>
        {permissions.groups().map(({ group, permissions: keys }) => (
          <fieldset key={group} className="hd-access-choices">
            {group !== "" && <legend>{group}</legend>}
            {keys.map((key) => (
              <Checkbox
                key={key}
                label={permissions.label(key)}
                disabled={isAdmin}
                checked={isAdmin || granted.includes(key)}
                onChange={(event) =>
                  setGranted(toggled(granted, key, event.target.checked))
                }
              />
            ))}
          </fieldset>
        ))}
        {dimensions.keys.length > 0 && !isAdmin && (
          <fieldset className="hd-access-choices">
            <legend>{words.limited}</legend>
            <p className="hd-access-muted">{words.limitedHint}</p>
            {dimensions.list().map((dimension) => (
              <Checkbox
                key={dimension.key}
                label={dimension.label}
                checked={limited.includes(dimension.key)}
                onChange={(event) =>
                  setLimited(
                    toggled(limited, dimension.key, event.target.checked)
                  )
                }
              />
            ))}
          </fieldset>
        )}
      </form>
    </Modal>
  );
};

export type { RoleDialogProps };
export { RoleDialog };
