import { fillText } from "@handijitcom/app-kit";
import {
  checkSecret,
  isPermissionKey,
  throttleDelay,
} from "@handijitcom/access";
import type { CredentialRefusal, CredentialResult } from "@handijitcom/access";

import { createAttempts, seconds } from "./attempts";
import type { StoreContext } from "./context";
import { ACCESS_TABLES } from "./tables";
import type { AdminPasswordApi, OpeningApi } from "./store-types";

type Purpose = "opening" | "admin";

const TABLE = ACCESS_TABLES.secret.name;

/** A new password must arrive as text; anything else is the caller's mistake. */
const text = (value: unknown, what: string): void => {
  if (typeof value !== "string")
    throw new TypeError(`${what} must be a string`);
};

/**
 * The computer's passwords that belong to no user (`access_secret`, never synced): the opening
 * password the program asks before it opens, and the administrator password that confirms a
 * delete or a cancel for a few minutes. Wrong tries wait as a sign-in's; no hash ever reaches
 * the journal.
 */
const createSecrets = (
  ctx: StoreContext
): { opening: OpeningApi; adminPassword: AdminPasswordApi } => {
  const { texts } = ctx;
  const attempts = createAttempts(ctx);

  const hashOf = (purpose: Purpose): string | null =>
    ctx.get<{ secret_hash: string }>(
      "SELECT secret_hash FROM access_secret WHERE purpose = ?",
      purpose
    )?.secret_hash ?? null;

  const write = (purpose: Purpose, password: string): void => {
    ctx.run(
      `INSERT INTO access_secret (purpose, secret_hash, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (purpose) DO UPDATE SET secret_hash = excluded.secret_hash, updated_at = excluded.updated_at`,
      purpose,
      ctx.hasher.hash(password),
      ctx.data.now()
    );
    // A new password starts with a clean slate.
    ctx.run("DELETE FROM access_attempt WHERE purpose = ?", purpose);
  };

  const event = (
    type: string,
    purpose: Purpose,
    facts: Readonly<Record<string, string | number | null>> = {}
  ): void => {
    ctx.event(type, purpose, ctx.data.actor(), facts, TABLE);
  };

  /** Checks `password` against the stored hash, counting misses; null when right. */
  const tryPassword = (
    purpose: Purpose,
    hash: string,
    password: unknown,
    words: { wrong: string; wrongThenWait: string },
    failure: string
  ): CredentialRefusal | null => {
    const at = ctx.nowMs();
    const misses = attempts.read(purpose);
    if (misses.lockedUntil !== null && Date.parse(misses.lockedUntil) > at) {
      const wait = seconds(Date.parse(misses.lockedUntil) - at);
      return ctx.refuse(
        "THROTTLED",
        texts.signIn.throttled,
        { seconds: wait },
        { retryAfterSeconds: wait }
      );
    }
    if (typeof password === "string" && ctx.hasher.verify(password, hash)) {
      if (misses.failed !== 0)
        attempts.store(purpose, { failed: 0, lockedUntil: null });
      if (ctx.hasher.needsRehash(hash)) write(purpose, password);
      return null;
    }
    const failed = misses.failed + 1;
    const delay = throttleDelay(failed, ctx.throttle);
    attempts.store(purpose, {
      failed,
      lockedUntil: delay === 0 ? null : new Date(at + delay).toISOString(),
    });
    event(failure, purpose, { failed });
    if (delay > 0) {
      const wait = seconds(delay);
      return ctx.refuse(
        "THROTTLED",
        words.wrongThenWait,
        { failed, seconds: wait },
        { retryAfterSeconds: wait }
      );
    }
    const left = ctx.throttle.maxAttempts - failed;
    return ctx.refuse(
      "WRONG_SECRET",
      words.wrong,
      { left },
      { attemptsLeft: left }
    );
  };

  const policyProblem = (password: string): string | null =>
    checkSecret("password", password, { policy: ctx.policy, texts });

  const opening: OpeningApi = {
    status: () => ({ on: hashOf("opening") !== null }),
    set: ({ password }) =>
      ctx.transaction((): CredentialResult => {
        if (password === null) {
          if (hashOf("opening") !== null) {
            ctx.run("DELETE FROM access_secret WHERE purpose = 'opening'");
            ctx.run("DELETE FROM access_attempt WHERE purpose = 'opening'");
            event("access.opening_password_removed", "opening");
          }
          return { ok: true, message: texts.opening.removed };
        }
        text(password, "opening.set: password");
        const problem = policyProblem(password);
        if (problem !== null) return ctx.refuse("INVALID", problem);
        write("opening", password);
        event("access.opening_password_set", "opening");
        return { ok: true, message: texts.opening.set };
      }),
    verify: ({ password }) =>
      ctx.transaction((): CredentialResult => {
        const hash = hashOf("opening");
        if (hash === null) return { ok: true, message: texts.opening.notSet };
        const refused = tryPassword(
          "opening",
          hash,
          password,
          texts.opening,
          "access.opening_failed"
        );
        return refused ?? { ok: true, message: texts.opening.opened };
      }),
  };

  const adminPassword: AdminPasswordApi = {
    status: () => ({ set: hashOf("admin") !== null }),
    set: ({ current = null, password }) =>
      ctx.transaction((): CredentialResult => {
        text(password, "adminPassword.set: password");
        const problem = policyProblem(password);
        if (problem !== null) return ctx.refuse("INVALID", problem);
        const hash = hashOf("admin");
        if (hash === null) {
          write("admin", password);
          event("access.admin_password_set", "admin");
          return { ok: true, message: texts.adminPassword.set };
        }
        if (current === null || current === "")
          return ctx.refuse("INVALID", texts.adminPassword.currentNeeded);
        const refused = tryPassword(
          "admin",
          hash,
          current,
          texts.adminPassword,
          "access.admin_password_failed"
        );
        if (refused !== null) return refused;
        if (current === password)
          return ctx.refuse("INVALID", texts.adminPassword.same);
        write("admin", password);
        event("access.admin_password_changed", "admin");
        return { ok: true, message: texts.adminPassword.changed };
      }),
    verify: ({ password, purpose }) =>
      ctx.transaction(() => {
        if (!isPermissionKey(purpose))
          return ctx.refuse("INVALID", texts.adminPassword.purpose);
        const hash = hashOf("admin");
        if (hash === null)
          return ctx.refuse("NO_SECRET", texts.adminPassword.notSet);
        const refused = tryPassword(
          "admin",
          hash,
          password,
          texts.adminPassword,
          "access.admin_password_failed"
        );
        if (refused !== null) return refused;
        event("access.admin_password_confirmed", "admin", { purpose });
        return {
          ok: true as const,
          purpose,
          expiresAt: new Date(
            ctx.nowMs() + ctx.confirmMinutes * 60_000
          ).toISOString(),
          message: fillText(texts.adminPassword.confirmed, {
            minutes: ctx.confirmMinutes,
          }),
        };
      }),
  };

  return { opening, adminPassword };
};

export { createSecrets };
