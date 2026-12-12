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

/** Props of `RecoveryKeyDialog`. */
type RecoveryKeyDialogProps = {
  /** The administrator the key is for. */
  userId: string;
  /** The administrator has a key already: a new one needs their password. */
  hasKey: boolean;
  /** A key was made (shown in the window until it closes). */
  onCreated?: () => void;
  onClose: () => void;
};

/**
 * Makes an administrator's recovery key and shows it once: written down, it sets a new password
 * offline when the old one is forgotten. A new key in place of the old asks for the password.
 */
const RecoveryKeyDialog = ({
  userId,
  hasKey,
  onCreated,
  onClose,
}: RecoveryKeyDialogProps): ReactElement => {
  const { client, texts } = useAccess();
  const words = texts.recovery;
  const formId = useId();
  const [password, setPassword] = useState("");
  const [key, setKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setIsBusy(true);
    setError(null);
    try {
      const result = await client.recovery.create({
        userId,
        password: hasKey ? password : null,
      });
      if (!result.ok) {
        setPassword("");
        setError(result.message);
        return;
      }
      setKey(result.key);
      onCreated?.();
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
      title={words.title}
      description={words.hint}
      footer={
        key === null ? (
          <>
            <Button
              type="button"
              variant={UIVariant.SECONDARY}
              onClick={onClose}
            >
              {texts.common.cancel}
            </Button>
            <Button
              type="submit"
              form={formId}
              variant={UIVariant.PRIMARY}
              isLoading={isBusy}
            >
              {hasKey ? words.renew : words.create}
            </Button>
          </>
        ) : (
          <Button type="button" variant={UIVariant.PRIMARY} onClick={onClose}>
            {texts.common.close}
          </Button>
        )
      }
    >
      {key === null ? (
        <form
          noValidate
          id={formId}
          className="hd-access-form"
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          {error !== null && <Alert tone="danger">{error}</Alert>}
          {hasKey && (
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
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              )}
            </Field>
          )}
        </form>
      ) : (
        <div className="hd-access-form">
          <p>{words.shown}</p>
          <p className="hd-access-key">{key}</p>
        </div>
      )}
    </Modal>
  );
};

export type { RecoveryKeyDialogProps };
export { RecoveryKeyDialog };
