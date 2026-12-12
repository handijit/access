import type { StoreContext } from "./context";

/** What wrong tries `access_attempt` counts: those that belong to no user. */
type AttemptPurpose = "recovery" | "opening" | "admin";

/** The wrong tries in a row and the wait they set. */
type Misses = { failed: number; lockedUntil: string | null };

/** Whole seconds of a wait, rounded up so a wait of 0.2 s still says 1. */
const seconds = (ms: number): number => Math.ceil(ms / 1000);

/** Reads and writes the wrong tries counted on this computer (`access_attempt`). */
type Attempts = {
  read: (purpose: AttemptPurpose) => Misses;
  store: (purpose: AttemptPurpose, misses: Misses) => void;
};

const createAttempts = (ctx: StoreContext): Attempts => {
  const read = (purpose: AttemptPurpose): Misses => {
    const stored = ctx.get<{
      failed_attempts: number;
      locked_until: string | null;
    }>(
      "SELECT failed_attempts, locked_until FROM access_attempt WHERE purpose = ?",
      purpose
    );
    return {
      failed: stored?.failed_attempts ?? 0,
      lockedUntil: stored?.locked_until ?? null,
    };
  };

  const store = (purpose: AttemptPurpose, misses: Misses): void => {
    if (misses.failed === 0) {
      ctx.run("DELETE FROM access_attempt WHERE purpose = ?", purpose);
      return;
    }
    ctx.run(
      `INSERT INTO access_attempt (purpose, failed_attempts, locked_until) VALUES (?, ?, ?)
       ON CONFLICT (purpose) DO UPDATE SET failed_attempts = excluded.failed_attempts,
         locked_until = excluded.locked_until`,
      purpose,
      misses.failed,
      misses.lockedUntil
    );
  };

  return { read, store };
};

export type { AttemptPurpose, Misses };
export { createAttempts, seconds };
