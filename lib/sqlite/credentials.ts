import { fillText } from "@handijitcom/app-kit";
import {
  checkSecret,
  newRecoveryKey,
  normalizeRecoveryKey,
  throttleDelay,
} from "@handijitcom/access";
import type {
  CredentialRefusal,
  CredentialResult,
  RecoveryKeyResult,
  SessionInfo,
  Verification,
} from "@handijitcom/access";

import type { Misses } from "./attempts";
import { createAttempts, seconds } from "./attempts";
import type { StoreContext, UserRow } from "./context";
import type { UsersPart } from "./users";
import type { AccessStore, RecoveryApi } from "./store-types";

/** A new secret must arrive as text; anything else is the caller's mistake. */
const text = (value: unknown, what: string): void => {
  if (typeof value !== "string")
    throw new TypeError(`${what} must be a string`);
};

/** The credential flows: sign-in, one's own secret, the claim, users off and recovery. */
const createCredentials = (
  ctx: StoreContext,
  users: UsersPart
): Pick<
  AccessStore,
  "signIn" | "changeOwnSecret" | "claimSecret" | "disableAll"
> & {
  session: (userId: string | null, opening: boolean) => SessionInfo;
  recovery: RecoveryApi;
} => {
  const { texts, stores } = ctx;
  const secretWord = (user: UserRow): string =>
    texts.secretWords[user.secret_kind];
  const secretInline = (user: UserRow): string =>
    texts.secretWordsInline[user.secret_kind];

  const attempts = createAttempts(ctx);

  // A user's misses live on the user (local columns): never synced, never journaled as values.
  const storeMisses = (user: UserRow, misses: Misses): void => {
    ctx.run(
      "UPDATE access_user SET failed_attempts = ?, locked_until = ? WHERE id = ?",
      misses.failed,
      misses.lockedUntil,
      user.id
    );
  };

  /**
   * Checks the secret of an active user, counting misses: after the policy's tries the user
   * waits, longer each time. Sign-in, a change of one's own secret, an approval, turning users
   * off and replacing a recovery key all pass through here, so none is a way round the wait.
   * A hash made with a lower cost is made again after a right secret. Null when it is right.
   */
  const attempt = (
    user: UserRow,
    secret: unknown,
    failure: string
  ): CredentialRefusal | null => {
    if (user.status !== "active")
      return ctx.refuse("PASSIVE", texts.signIn.passive, { name: user.name });
    if (user.secret_hash === null)
      return ctx.refuse("NO_SECRET", texts.signIn.noSecret, {
        name: user.name,
        secret: secretInline(user),
      });
    const at = ctx.nowMs();
    const misses: Misses = {
      failed: user.failed_attempts,
      lockedUntil: user.locked_until,
    };
    if (misses.lockedUntil !== null && Date.parse(misses.lockedUntil) > at) {
      const wait = seconds(Date.parse(misses.lockedUntil) - at);
      return ctx.refuse(
        "THROTTLED",
        texts.signIn.throttled,
        { seconds: wait },
        { retryAfterSeconds: wait }
      );
    }
    if (
      typeof secret === "string" &&
      ctx.hasher.verify(secret, user.secret_hash)
    ) {
      if (misses.failed !== 0 || misses.lockedUntil !== null)
        storeMisses(user, { failed: 0, lockedUntil: null });
      if (ctx.hasher.needsRehash(user.secret_hash))
        ctx.run(
          "UPDATE access_user SET secret_hash = ? WHERE id = ?",
          ctx.hasher.hash(secret),
          user.id
        );
      return null;
    }
    const failed = misses.failed + 1;
    const delay = throttleDelay(failed, ctx.throttle);
    storeMisses(user, {
      failed,
      lockedUntil: delay === 0 ? null : new Date(at + delay).toISOString(),
    });
    ctx.event(failure, user.id, user.id, { failed });
    if (delay > 0) {
      const wait = seconds(delay);
      return ctx.refuse(
        "THROTTLED",
        texts.signIn.wrongThenWait,
        { secret: secretWord(user), failed, seconds: wait },
        { retryAfterSeconds: wait }
      );
    }
    const left = ctx.throttle.maxAttempts - failed;
    return ctx.refuse(
      "WRONG_SECRET",
      texts.signIn.wrong,
      { secret: secretWord(user), left },
      { attemptsLeft: left }
    );
  };

  const notFound = (): CredentialRefusal =>
    ctx.refuse("NOT_FOUND", texts.users.notFound);

  const signIn: AccessStore["signIn"] = ({ code, secret }) =>
    ctx.transaction((): Verification => {
      const user = users.rowByCode(code);
      if (user === undefined)
        return ctx.refuse("NOT_FOUND", texts.signIn.notFound);
      const refused = attempt(user, secret, "access.sign_in_failed");
      if (refused !== null) return refused;
      ctx.run(
        "UPDATE access_user SET last_sign_in_at = ? WHERE id = ?",
        ctx.data.now(),
        user.id
      );
      ctx.event("access.sign_in", user.id, user.id);
      return { ok: true, user: users.sessionUser(user) };
    });

  const hasAnyRecoveryKey = (): boolean =>
    users.admins().some((admin) => admin.hasRecoveryKey);

  const session = (userId: string | null, opening: boolean): SessionInfo => {
    const user = userId === null ? undefined : users.liveRow(userId);
    return {
      enabled: users.isEnabled(),
      tiles: users.tiles(),
      user:
        user !== undefined && user.status === "active"
          ? users.sessionUser(user)
          : null,
      hasRecoveryKey: hasAnyRecoveryKey(),
      opening,
    };
  };

  const changeOwnSecret: AccessStore["changeOwnSecret"] = ({
    userId,
    current,
    next,
  }) =>
    ctx.transaction((): CredentialResult => {
      text(next, "changeOwnSecret: next");
      const user = users.liveRow(userId);
      if (user === undefined) return notFound();
      const refused = attempt(user, current, "access.secret_change_failed");
      if (refused !== null) return refused;
      const problem = checkSecret(user.secret_kind, next, {
        policy: ctx.policy,
        texts,
      });
      if (problem !== null) return ctx.refuse("INVALID", problem);
      if (current === next)
        return ctx.refuse("INVALID", texts.secret.same, {
          secret: secretInline(user),
        });
      users.writeSecret(user.id, next);
      ctx.event("access.secret_changed", user.id, user.id);
      return {
        ok: true,
        message: fillText(texts.secret.changed, { secret: secretWord(user) }),
      };
    });

  const claimSecret: AccessStore["claimSecret"] = ({
    code,
    secret,
    approver,
  }) =>
    ctx.transaction((): CredentialResult => {
      text(secret, "claimSecret: secret");
      const user = users.rowByCode(code);
      if (user === undefined)
        return ctx.refuse("NOT_FOUND", texts.signIn.notFound);
      if (user.status !== "active")
        return ctx.refuse("PASSIVE", texts.signIn.passive, { name: user.name });
      if (user.secret_hash !== null)
        return ctx.refuse("CONFLICT", texts.secret.alreadySet, {
          name: user.name,
          secret: secretInline(user),
        });
      const problem = checkSecret(user.secret_kind, secret, {
        policy: ctx.policy,
        texts,
      });
      if (problem !== null) return ctx.refuse("INVALID", problem);
      const anyoneHasSecret =
        ctx.get(
          "SELECT 1 AS found FROM access_user WHERE status = 'active' AND deleted_at IS NULL AND secret_hash IS NOT NULL LIMIT 1"
        ) !== undefined;
      let approvedBy: string | null = null;
      if (!anyoneHasSecret) {
        // The first secret of this computer is its key: an administrator's password.
        if (!users.isAdminRow(user) || user.secret_kind !== "password")
          return ctx.refuse("FORBIDDEN", texts.secret.firstAdmin);
      } else {
        if (approver === undefined || approver === null)
          return ctx.refuse("FORBIDDEN", texts.secret.approverNeeded, {
            secret: secretInline(user),
          });
        const admin = users.rowByCode(approver.code);
        if (admin === undefined)
          return ctx.refuse("NOT_FOUND", texts.signIn.notFound);
        const refused = attempt(
          admin,
          approver.secret,
          "access.approval_failed"
        );
        if (refused !== null) return refused;
        if (!users.isAdminRow(admin))
          return ctx.refuse("FORBIDDEN", texts.secret.approverNotAdmin);
        approvedBy = admin.id;
      }
      users.writeSecret(user.id, secret);
      ctx.event("access.secret_claimed", user.id, user.id, {
        approver: approvedBy,
      });
      return {
        ok: true,
        message: fillText(texts.secret.set, { secret: secretWord(user) }),
      };
    });

  const disableAll: AccessStore["disableAll"] = ({ userId, password }) =>
    ctx.transaction((): CredentialResult => {
      const user = users.liveRow(userId);
      if (user === undefined) return notFound();
      if (!users.isAdminRow(user))
        return ctx.refuse("FORBIDDEN", texts.users.onlyAdminDisables);
      const refused = attempt(user, password, "access.users_off_failed");
      if (refused !== null) return refused;
      const active = stores.user.list({ where: "status = 'active'" });
      for (const each of active)
        stores.user.update(each.id, each.version, { status: "passive" });
      ctx.event("access.users_disabled", user.id, user.id, {
        users: active.length,
      });
      return { ok: true, message: texts.users.disabled };
    });

  // ------------------------------------------------------------------------- recovery ---

  const isActiveAdmin = (user: UserRow | undefined): user is UserRow =>
    user !== undefined && user.status === "active" && users.isAdminRow(user);

  const create: RecoveryApi["create"] = ({ userId, password = null }) =>
    ctx.transaction((): RecoveryKeyResult => {
      const user = users.liveRow(userId);
      if (user === undefined) return notFound();
      if (!isActiveAdmin(user))
        return ctx.refuse("FORBIDDEN", texts.recovery.onlyAdmin);
      const replacing = user.recovery_key_hash !== null;
      if (replacing) {
        if (password === null || password === "")
          return ctx.refuse("INVALID", texts.recovery.passwordForNew);
        const refused = attempt(user, password, "access.recovery_key_failed");
        if (refused !== null) return refused;
      }
      const key = newRecoveryKey();
      ctx.run(
        "UPDATE access_user SET recovery_key_hash = ? WHERE id = ?",
        ctx.hasher.hash(normalizeRecoveryKey(key) as string),
        user.id
      );
      ctx.event(
        replacing
          ? "access.recovery_key_renewed"
          : "access.recovery_key_created",
        user.id,
        user.id
      );
      return { ok: true, key };
    });

  const recover: RecoveryApi["recover"] = ({ userId, key, secret }) =>
    ctx.transaction((): CredentialResult => {
      text(secret, "recovery.recover: secret");
      if (!users.isEnabled())
        return ctx.refuse("USERS_OFF", texts.recovery.usersOff);
      const user = users.liveRow(userId);
      if (!isActiveAdmin(user))
        return ctx.refuse("FORBIDDEN", texts.recovery.notAdmin);
      if (user.recovery_key_hash === null)
        return ctx.refuse("NO_KEY", texts.recovery.noKey);
      // The new password is checked first, so a key typed with a short password is not spent
      // on a refusal and does not count as a wrong key.
      const problem = checkSecret("password", secret, {
        policy: ctx.policy,
        texts,
      });
      if (problem !== null) return ctx.refuse("INVALID", problem);
      // Wrong keys count for the installation, whichever administrator they name, so cycling
      // through the administrators gains no tries.
      const at = ctx.nowMs();
      const misses = attempts.read("recovery");
      if (misses.lockedUntil !== null && Date.parse(misses.lockedUntil) > at) {
        const wait = seconds(Date.parse(misses.lockedUntil) - at);
        return ctx.refuse(
          "THROTTLED",
          texts.recovery.throttled,
          { seconds: wait },
          { retryAfterSeconds: wait }
        );
      }
      const letters =
        typeof key === "string" ? normalizeRecoveryKey(key) : null;
      if (
        letters === null ||
        !ctx.hasher.verify(letters, user.recovery_key_hash)
      ) {
        const failed = misses.failed + 1;
        const delay = throttleDelay(failed, ctx.throttle);
        attempts.store("recovery", {
          failed,
          lockedUntil: delay === 0 ? null : new Date(at + delay).toISOString(),
        });
        ctx.event("access.recovery_failed", user.id, null, { failed });
        if (delay > 0) {
          const wait = seconds(delay);
          return ctx.refuse(
            "THROTTLED",
            texts.recovery.wrongThenWait,
            { failed, seconds: wait },
            { retryAfterSeconds: wait }
          );
        }
        const left = ctx.throttle.maxAttempts - failed;
        return ctx.refuse(
          "WRONG_KEY",
          texts.recovery.wrong,
          { left },
          { attemptsLeft: left }
        );
      }
      attempts.store("recovery", { failed: 0, lockedUntil: null });
      if (user.secret_kind !== "password")
        stores.user.update(user.id, user.version, { secret_kind: "password" });
      users.writeSecret(user.id, secret);
      ctx.run(
        "UPDATE access_user SET recovery_key_hash = NULL WHERE id = ?",
        user.id
      );
      ctx.event("access.recovered", user.id, user.id);
      return { ok: true, message: texts.recovery.recovered };
    });

  return {
    session,
    signIn,
    changeOwnSecret,
    claimSecret,
    disableAll,
    recovery: {
      status: () => ({ enabled: users.isEnabled(), admins: users.admins() }),
      create,
      recover,
    },
  };
};

export { createCredentials };
