import type { Confirmation } from "@handijitcom/access";
import {
  Alert,
  Button,
  Field,
  Modal,
  PasswordInput,
  UIVariant,
} from "@handijitcom/ui";
import type { FormEvent, ReactElement } from "react";
import { useId, useState } from "react";

import { useAccess } from "../provider/access-provider";
import { messageOf } from "../provider/use-load";

/** Props of `AdminPasswordDialog`. */
type AdminPasswordDialogProps = {
  /** What is confirmed: a key such as `records.delete`, as the channel checks it. */
  purpose: string;
  /** One line under the title: what is about to happen ("12 kayıt silinecek"). */
  description?: string;
  /** The password was right: the confirmation holds until `expiresAt`. */
  onConfirmed: (confirmation: Confirmation) => void;
  onClose: () => void;
};

/**
 * Asks for the administrator password before a delete, a cancel or a risk override (yönetici
 * parolasıyla kısa süreli onay). The main process checks it and holds the confirmation for a
 * few minutes, so the next such action in that time goes through without asking again.
 */
const AdminPasswordDialog = ({
  purpose,
  description,
  onConfirmed,
  onClose,
}: AdminPasswordDialogProps): ReactElement => {
  const { client, texts } = useAccess();
  const words = texts.confirm;
  const formId = useId();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setIsBusy(true);
    setError(null);
    try {
      const result = await client.adminPassword.verify({ password, purpose });
      if (!result.ok) {
        setPassword("");
        setError(result.message);
        return;
      }
      onConfirmed({ purpose: result.purpose, expiresAt: result.expiresAt });
    } catch (caught) {
      setError(messageOf(caught, texts.common.failed));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Modal
      isOpen
      size="sm"
      closeLabel={texts.common.close}
      onClose={onClose}
      title={words.title}
      {...(description === undefined ? {} : { description })}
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
            {words.confirm}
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
          label={words.password}
          isRequired
          requiredLabel={texts.common.required}
        >
          {(props) => (
            <PasswordInput
              {...props}
              showLabel={texts.common.showSecret}
              hideLabel={texts.common.hideSecret}
              autoComplete="off"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          )}
        </Field>
      </form>
    </Modal>
  );
};

export type { AdminPasswordDialogProps };
export { AdminPasswordDialog };
