import { fillText } from "@handijitcom/app-kit";
import type {
  SessionStatus,
  SignInResult,
  UserTile,
} from "@handijitcom/access";
import {
  Alert,
  Button,
  Field,
  Heading,
  Input,
  PasswordInput,
  Select,
  UIVariant,
} from "@handijitcom/ui";
import type { FormEvent, ReactElement, ReactNode } from "react";
import { useEffect, useId, useState } from "react";

import { useAccess } from "../provider/access-provider";
import { messageOf, useLoad } from "../provider/use-load";

/** Props of `LockScreen`. */
type LockScreenProps = {
  /** The program may be used now: users off, or signed in and unlocked, and opened. */
  onOpen: (status: SessionStatus) => void;
  testId?: string;
};

type Mode =
  | { kind: "tiles" }
  | { kind: "secret"; tile: UserTile }
  | { kind: "claim"; tile: UserTile }
  | { kind: "recover" };

const isOpen = (status: SessionStatus): boolean =>
  status.loaded &&
  !status.openingLocked &&
  (!status.enabled || (status.user !== null && !status.locked));

/** One secret field with the show and hide words of the screens. */
const SecretField = ({
  label,
  value,
  onChange,
  isPin = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  isPin?: boolean;
}): ReactElement => {
  const { texts } = useAccess();
  return (
    <Field label={label} isRequired requiredLabel={texts.common.required}>
      {(props) => (
        <PasswordInput
          {...props}
          showLabel={texts.common.showSecret}
          hideLabel={texts.common.hideSecret}
          autoComplete="off"
          {...(isPin ? { inputMode: "numeric" as const } : {})}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
};

/** A form of the lock screen: its fields, its error and its submit button. */
const LockForm = ({
  error,
  submitLabel,
  isBusy,
  onSubmit,
  children,
  extra,
}: {
  error: string | null;
  submitLabel: string;
  isBusy: boolean;
  onSubmit: () => void;
  children: ReactNode;
  extra?: ReactNode;
}): ReactElement => (
  <form
    noValidate
    className="hd-access-form"
    onSubmit={(event: FormEvent) => {
      event.preventDefault();
      onSubmit();
    }}
  >
    {error !== null && <Alert tone="danger">{error}</Alert>}
    {children}
    <div className="hd-access-actions">
      {extra}
      <Button type="submit" variant={UIVariant.PRIMARY} isLoading={isBusy}>
        {submitLabel}
      </Button>
    </div>
  </form>
);

/**
 * The lock screen: the opening password first when the computer has one, then the users' tiles
 * with a PIN or a password, the unlock of a locked session, the claim of a secret on a new
 * computer and the administrator's recovery with the recovery key. It tells the host when the
 * program may be used (`onOpen`).
 */
const LockScreen = ({ onOpen, testId }: LockScreenProps): ReactElement => {
  const { client, texts } = useAccess();
  const words = texts.lock;
  const titleId = useId();
  const load = useLoad(
    () => client.session.status(),
    "status",
    texts.common.loadFailed
  );
  const [status, setStatus] = useState<SessionStatus | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: "tiles" });
  const [secret, setSecret] = useState("");
  const [repeat, setRepeat] = useState("");
  const [approverCode, setApproverCode] = useState("");
  const [approverSecret, setApproverSecret] = useState("");
  const [adminId, setAdminId] = useState<string | null>(null);
  const [admins, setAdmins] = useState<{ id: string; name: string }[]>([]);
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const current = status ?? load.data;

  useEffect(() => {
    if (load.data !== null && isOpen(load.data)) onOpen(load.data);
  }, [load.data, onOpen]);

  const go = (next: Mode): void => {
    setMode(next);
    setSecret("");
    setRepeat("");
    setApproverCode("");
    setApproverSecret("");
    setKey("");
    setError(null);
  };

  /** Runs a call; a status it answers is taken, a refusal is shown. */
  const run = async (call: () => Promise<SignInResult>): Promise<void> => {
    setIsBusy(true);
    setError(null);
    try {
      const result = await call();
      if (!result.ok) {
        setSecret("");
        setError(result.message);
        return;
      }
      setStatus(result.status);
      go({ kind: "tiles" });
      if (isOpen(result.status)) onOpen(result.status);
    } catch (caught) {
      setError(messageOf(caught, texts.common.failed));
    } finally {
      setIsBusy(false);
    }
  };

  const claim = async (tile: UserTile): Promise<void> => {
    if (secret !== repeat) {
      setError(words.mismatch);
      return;
    }
    setIsBusy(true);
    try {
      const result = await client.session.claimSecret({
        code: tile.code,
        secret,
        approver:
          approverCode.trim() === ""
            ? null
            : { code: approverCode.trim(), secret: approverSecret },
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setNotice(result.message);
      go({ kind: "secret", tile: { ...tile, hasSecret: true } });
      // The tiles read before the claim still say "no secret here": read them again, so going
      // back and choosing the user asks for the secret instead of a second claim.
      setStatus(await client.session.status());
    } catch (caught) {
      setError(messageOf(caught, texts.common.failed));
    } finally {
      setIsBusy(false);
    }
  };

  const openRecovery = async (): Promise<void> => {
    go({ kind: "recover" });
    try {
      const found = (await client.session.recoveryAdmins()).filter(
        (admin) => admin.hasRecoveryKey
      );
      setAdmins(found);
      setAdminId(found[0]?.id ?? null);
    } catch (caught) {
      setError(messageOf(caught, texts.common.failed));
    }
  };

  const recover = async (): Promise<void> => {
    if (adminId === null) return;
    setIsBusy(true);
    try {
      const result = await client.session.recover({
        userId: adminId,
        key,
        secret,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setNotice(result.message);
      go({ kind: "tiles" });
    } catch (caught) {
      setError(messageOf(caught, texts.common.failed));
    } finally {
      setIsBusy(false);
    }
  };

  const secretWord = (tile: UserTile): string =>
    tile.secretKind === "pin" ? words.secretPin : words.secretPassword;

  let body: ReactNode;
  let title = words.title;
  if (current === null) {
    body =
      load.error === null ? (
        <p className="hd-access-muted">{words.loading}</p>
      ) : (
        <Alert
          tone="danger"
          action={
            <Button
              type="button"
              variant={UIVariant.SECONDARY}
              onClick={load.reload}
            >
              {words.back}
            </Button>
          }
        >
          {load.error}
        </Alert>
      );
  } else if (current.openingLocked) {
    title = words.openingTitle;
    body = (
      <LockForm
        error={error}
        submitLabel={words.open}
        isBusy={isBusy}
        onSubmit={() => {
          void run(() => client.session.openProgram(secret));
        }}
      >
        <p className="hd-access-muted">{words.openingHint}</p>
        <SecretField
          label={words.openingPassword}
          value={secret}
          onChange={setSecret}
        />
      </LockForm>
    );
  } else if (current.locked && current.user !== null) {
    const user = current.user;
    body = (
      <LockForm
        error={error}
        submitLabel={words.unlock}
        isBusy={isBusy}
        onSubmit={() => {
          void run(() => client.session.unlock(secret));
        }}
        extra={
          <Button
            type="button"
            variant={UIVariant.SECONDARY}
            onClick={() => {
              void client.session
                .signOut()
                .then(setStatus, (caught: unknown) => {
                  setError(messageOf(caught, texts.common.failed));
                });
            }}
          >
            {words.otherUser}
          </Button>
        }
      >
        <p className="hd-access-muted">
          {fillText(words.lockedAs, { name: user.name })}
        </p>
        <SecretField
          label={secretWord(user)}
          value={secret}
          onChange={setSecret}
          isPin={user.secretKind === "pin"}
        />
      </LockForm>
    );
  } else if (mode.kind === "secret") {
    const { tile } = mode;
    body = (
      <LockForm
        error={error}
        submitLabel={words.signIn}
        isBusy={isBusy}
        onSubmit={() => {
          void run(() => client.session.signIn({ code: tile.code, secret }));
        }}
        extra={
          <Button
            type="button"
            variant={UIVariant.SECONDARY}
            onClick={() => go({ kind: "tiles" })}
          >
            {words.back}
          </Button>
        }
      >
        <p className="hd-access-muted">{tile.name}</p>
        <SecretField
          label={secretWord(tile)}
          value={secret}
          onChange={setSecret}
          isPin={tile.secretKind === "pin"}
        />
      </LockForm>
    );
  } else if (mode.kind === "claim") {
    const { tile } = mode;
    const word = secretWord(tile);
    title = fillText(words.claimTitle, {
      name: tile.name,
      secret:
        tile.secretKind === "pin"
          ? words.secretPinInline
          : words.secretPasswordInline,
    });
    body = (
      <LockForm
        error={error}
        submitLabel={words.claim}
        isBusy={isBusy}
        onSubmit={() => {
          void claim(tile);
        }}
        extra={
          <Button
            type="button"
            variant={UIVariant.SECONDARY}
            onClick={() => go({ kind: "tiles" })}
          >
            {words.back}
          </Button>
        }
      >
        <p className="hd-access-muted">{words.claimHint}</p>
        <SecretField
          label={fillText(words.newSecret, { secret: word })}
          value={secret}
          onChange={setSecret}
          isPin={tile.secretKind === "pin"}
        />
        <SecretField
          label={fillText(words.repeatSecret, { secret: word })}
          value={repeat}
          onChange={setRepeat}
          isPin={tile.secretKind === "pin"}
        />
        <Field label={words.approverCode}>
          {(props) => (
            <Input
              {...props}
              autoComplete="off"
              value={approverCode}
              onChange={(event) => setApproverCode(event.target.value)}
            />
          )}
        </Field>
        <Field label={words.approverSecret}>
          {(props) => (
            <PasswordInput
              {...props}
              showLabel={texts.common.showSecret}
              hideLabel={texts.common.hideSecret}
              autoComplete="off"
              value={approverSecret}
              onChange={(event) => setApproverSecret(event.target.value)}
            />
          )}
        </Field>
      </LockForm>
    );
  } else if (mode.kind === "recover") {
    title = words.recoverTitle;
    body = (
      <LockForm
        error={error}
        submitLabel={words.recover}
        isBusy={isBusy}
        onSubmit={() => {
          void recover();
        }}
        extra={
          <Button
            type="button"
            variant={UIVariant.SECONDARY}
            onClick={() => go({ kind: "tiles" })}
          >
            {words.back}
          </Button>
        }
      >
        <Select
          label={words.recoverAdmin}
          value={adminId}
          options={admins.map((admin) => ({
            value: admin.id,
            label: admin.name,
          }))}
          onChange={setAdminId}
        />
        <Field
          label={words.recoverKey}
          isRequired
          requiredLabel={texts.common.required}
        >
          {(props) => (
            <Input
              {...props}
              isTechnical
              autoComplete="off"
              value={key}
              onChange={(event) => setKey(event.target.value)}
            />
          )}
        </Field>
        <SecretField
          label={words.recoverPassword}
          value={secret}
          onChange={setSecret}
        />
      </LockForm>
    );
  } else {
    body = (
      <>
        {current.tiles.length === 0 ? (
          <p className="hd-access-muted">{words.empty}</p>
        ) : (
          <ul className="hd-access-tiles" aria-label={words.chooseUser}>
            {current.tiles.map((tile) => (
              <li key={tile.id}>
                <button
                  type="button"
                  className="hd-access-tile"
                  onClick={() =>
                    go({ kind: tile.hasSecret ? "secret" : "claim", tile })
                  }
                >
                  <span className="hd-access-tile__name">{tile.name}</span>
                  <span className="hd-access-muted">{tile.roleName}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {current.canRecover && (
          <Button
            type="button"
            variant={UIVariant.GHOST}
            onClick={() => {
              void openRecovery();
            }}
          >
            {words.forgot}
          </Button>
        )}
      </>
    );
  }

  return (
    <section
      className="hd-access-lock"
      aria-labelledby={titleId}
      data-testid={testId}
    >
      <Heading level={1} size="md" id={titleId}>
        {title}
      </Heading>
      {notice !== null && <Alert tone="success">{notice}</Alert>}
      {body}
    </section>
  );
};

export type { LockScreenProps };
export { LockScreen };
