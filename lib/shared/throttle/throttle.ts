/** How wrong secrets in a row slow the next try down. */
type ThrottlePolicy = {
  /** Wrong tries in a row before the first wait. Default 5. */
  maxAttempts: number;
  /** The first wait, in milliseconds; each further miss doubles it. Default 30 000. */
  baseDelayMs: number;
  /** The longest wait, in milliseconds. Default 900 000 (15 minutes). */
  maxDelayMs: number;
};

/** Five tries, then 30 seconds, doubling with each further miss up to 15 minutes. */
const DEFAULT_THROTTLE: Readonly<ThrottlePolicy> = Object.freeze({
  maxAttempts: 5,
  baseDelayMs: 30_000,
  maxDelayMs: 15 * 60_000,
});

const positive = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? value
    : fallback;

/** A policy with every field sound: a missing or out-of-range field takes the default. */
const resolveThrottle = (
  policy: Partial<ThrottlePolicy> = {}
): Readonly<ThrottlePolicy> => {
  const baseDelayMs = positive(
    policy.baseDelayMs,
    DEFAULT_THROTTLE.baseDelayMs
  );
  return Object.freeze({
    maxAttempts: positive(policy.maxAttempts, DEFAULT_THROTTLE.maxAttempts),
    baseDelayMs,
    maxDelayMs: Math.max(
      baseDelayMs,
      positive(policy.maxDelayMs, DEFAULT_THROTTLE.maxDelayMs)
    ),
  });
};

/**
 * How long the next try waits after `failed` wrong secrets in a row, in milliseconds: 0 below
 * `maxAttempts`, then `baseDelayMs` doubling with each further miss, never above `maxDelayMs`.
 */
const throttleDelay = (
  failed: number,
  policy: Readonly<ThrottlePolicy> = DEFAULT_THROTTLE
): number => {
  if (!Number.isSafeInteger(failed) || failed < policy.maxAttempts) return 0;
  const doublings = failed - policy.maxAttempts;
  // 2 ** 53 already exceeds any wait; capping the exponent keeps the product finite.
  return Math.min(
    policy.maxDelayMs,
    policy.baseDelayMs * 2 ** Math.min(doublings, 53)
  );
};

export type { ThrottlePolicy };
export { DEFAULT_THROTTLE, resolveThrottle, throttleDelay };
