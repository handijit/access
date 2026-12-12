import { fillText, mergeTexts } from "@handijitcom/app-kit";

import { ACCESS_TEXTS } from "../texts/access.texts";
import type { AccessTextOverrides } from "../texts/access.texts";

/** What a user types to sign in: a PIN (digits, at the counter) or a password. */
type SecretKind = "pin" | "password";

/** The rules a new PIN or password must follow. */
type SecretPolicy = {
  /** A PIN's form. Default 4 to 8 digits. */
  pin: RegExp;
  /** A password's least length in characters. Default 8. */
  passwordMin: number;
  /** A password's greatest length, so hashing never meets a megabyte of text. Default 256. */
  passwordMax: number;
};

/** The default rules: a PIN of 4–8 digits, a password of 8–256 characters. */
const DEFAULT_SECRET_POLICY: Readonly<SecretPolicy> = Object.freeze({
  pin: /^\d{4,8}$/,
  passwordMin: 8,
  passwordMax: 256,
});

const SECRET_KINDS: ReadonlySet<string> = new Set<SecretKind>([
  "pin",
  "password",
]);

/** Whether `value` is `"pin"` or `"password"`. */
const isSecretKind = (value: unknown): value is SecretKind =>
  typeof value === "string" && SECRET_KINDS.has(value);

const positive = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? value
    : fallback;

/**
 * A policy with every field sound: a missing or out-of-range field takes the default (a PIN
 * pattern that is not a `RegExp`, a length that is not a positive whole number, a maximum
 * below the minimum).
 */
const resolveSecretPolicy = (
  policy: Partial<SecretPolicy> = {}
): Readonly<SecretPolicy> => {
  const passwordMin = positive(
    policy.passwordMin,
    DEFAULT_SECRET_POLICY.passwordMin
  );
  const passwordMax = positive(
    policy.passwordMax,
    DEFAULT_SECRET_POLICY.passwordMax
  );
  return Object.freeze({
    pin:
      policy.pin instanceof RegExp && !policy.pin.global && !policy.pin.sticky
        ? policy.pin
        : DEFAULT_SECRET_POLICY.pin,
    passwordMin,
    passwordMax:
      passwordMax >= passwordMin
        ? passwordMax
        : Math.max(DEFAULT_SECRET_POLICY.passwordMax, passwordMin),
  });
};

/**
 * What is wrong with a new PIN or password, as the sentence to show; null when it follows
 * the policy. Length counts characters (code points), not UTF-16 units.
 */
const checkSecret = (
  kind: SecretKind,
  secret: string,
  {
    policy = DEFAULT_SECRET_POLICY,
    texts,
  }: { policy?: Readonly<SecretPolicy>; texts?: AccessTextOverrides } = {}
): string | null => {
  const words = mergeTexts(ACCESS_TEXTS, texts).secret;
  if (kind === "pin") return policy.pin.test(secret) ? null : words.pin;
  const length = [...secret].length;
  if (length < policy.passwordMin)
    return fillText(words.passwordShort, { min: policy.passwordMin });
  if (length > policy.passwordMax)
    return fillText(words.passwordLong, { max: policy.passwordMax });
  return null;
};

/** A user's short code at the lock screen: 1–12 letters (Turkish ones too) or digits. */
const USER_CODE_PATTERN = /^[A-Za-z0-9ÇĞİÖŞÜçğıöşü]{1,12}$/;

/** Whether `value` is a user code (`USER_CODE_PATTERN`). */
const isUserCode = (value: unknown): value is string =>
  typeof value === "string" && USER_CODE_PATTERN.test(value);

export type { SecretKind, SecretPolicy };
export {
  checkSecret,
  DEFAULT_SECRET_POLICY,
  isSecretKind,
  isUserCode,
  resolveSecretPolicy,
  USER_CODE_PATTERN,
};
