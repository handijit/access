import { Buffer } from "node:buffer";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/**
 * The scrypt cost of a new hash (Node's `crypto.scrypt`): `cost` is N (a power of two),
 * `blockSize` r and `parallelization` p.
 */
type HashCost = {
  cost: number;
  blockSize: number;
  parallelization: number;
};

/**
 * The default cost: N = 2^15, r = 8, p = 3, one of the equal-strength scrypt settings of the
 * OWASP Password Storage Cheat Sheet. It needs 32 MiB (128 · N · r) instead of the 128 MiB of
 * N = 2^17, p = 1, which matters in a data process of a desktop program.
 */
const DEFAULT_HASH_COST: Readonly<HashCost> = Object.freeze({
  cost: 2 ** 15,
  blockSize: 8,
  parallelization: 3,
});

/** Hashes and checks PINs and passwords (`createSecretHasher`). */
type SecretHasher = {
  /** The stored form of `secret`: `scrypt$N$r$p$<salt base64>$<hash base64>`, a new salt each time. */
  hash: (secret: string) => string;
  /** True when `secret` matches `stored`; a malformed or out-of-bounds stored value never matches. */
  verify: (secret: string, stored: string) => boolean;
  /** True when `stored` was made with a lower cost than this hasher's (rehash after a sign-in). */
  needsRehash: (stored: string) => boolean;
};

/** Options of `createSecretHasher`. */
type SecretHasherOptions = Partial<HashCost> & {
  /** Random bytes for the salt; default `crypto.randomBytes`. */
  random?: (size: number) => Uint8Array;
};

const SALT_BYTES = 16;
const KEY_BYTES = 32;
// Bounds on a stored value's parameters: a hash read from a file never makes scrypt use more
// than 256 MiB (128 · N · r) or run p rounds without end.
const MAX_COST_TIMES_BLOCK = 2 ** 21;
const MAX_PARALLELIZATION = 16;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

type Parsed = HashCost & { salt: Buffer; expected: Buffer };

const isPowerOfTwo = (value: number): boolean =>
  Number.isSafeInteger(value) && value > 1 && (value & (value - 1)) === 0;

const withinBounds = ({
  cost,
  blockSize,
  parallelization,
}: HashCost): boolean =>
  isPowerOfTwo(cost) &&
  cost <= 2 ** 20 &&
  Number.isSafeInteger(blockSize) &&
  blockSize >= 1 &&
  cost * blockSize <= MAX_COST_TIMES_BLOCK &&
  Number.isSafeInteger(parallelization) &&
  parallelization >= 1 &&
  parallelization <= MAX_PARALLELIZATION;

const DIGITS = /^[1-9][0-9]{0,9}$/;

const parse = (stored: string): Parsed | null => {
  if (typeof stored !== "string") return null;
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const [, n, r, p, salt, hash] = parts as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  if (!DIGITS.test(n) || !DIGITS.test(r) || !DIGITS.test(p)) return null;
  if (!BASE64.test(salt) || !BASE64.test(hash)) return null;
  const parsed: Parsed = {
    cost: Number(n),
    blockSize: Number(r),
    parallelization: Number(p),
    salt: Buffer.from(salt, "base64"),
    expected: Buffer.from(hash, "base64"),
  };
  if (
    !withinBounds(parsed) ||
    parsed.salt.length < 8 ||
    parsed.expected.length < 16 ||
    parsed.expected.length > 64
  )
    return null;
  return parsed;
};

const derive = (
  secret: string,
  salt: Uint8Array,
  size: number,
  cost: HashCost
): Buffer =>
  scryptSync(secret.normalize("NFC"), salt, size, {
    N: cost.cost,
    r: cost.blockSize,
    p: cost.parallelization,
    // OpenSSL needs 128 · r · (N + 2) for V and 128 · r · p for B, and refuses above maxmem
    // (32 MiB by default, exactly the default cost's V). Twice the whole need leaves room for its
    // other buffers at every cost, also a small one read from a file.
    maxmem: 256 * cost.blockSize * (cost.cost + cost.parallelization + 2),
  });

/**
 * A PIN and password hasher on scrypt with a random salt per hash. The parameters travel with
 * the hash, so a later version can raise them and still verify what is stored
 * (`scrypt$N$r$p$salt$hash`). A cost out of bounds
 * throws `RangeError`. Secrets are NFC-normalized, so "ş" typed two ways is one password.
 */
const createSecretHasher = ({
  cost = DEFAULT_HASH_COST.cost,
  blockSize = DEFAULT_HASH_COST.blockSize,
  parallelization = DEFAULT_HASH_COST.parallelization,
  random = (size) => randomBytes(size),
}: SecretHasherOptions = {}): SecretHasher => {
  const params: HashCost = { cost, blockSize, parallelization };
  if (!withinBounds(params))
    throw new RangeError(
      `createSecretHasher: cost must be a power of two from 2 to 2^20, blockSize at least 1 with cost × blockSize at most 2^21, parallelization 1 to 16; received ${JSON.stringify(params)}`
    );
  return Object.freeze({
    hash: (secret: string) => {
      if (typeof secret !== "string")
        throw new TypeError("SecretHasher.hash: the secret is a string");
      const salt = random(SALT_BYTES);
      // The tag, not instanceof: a Buffer from another realm (a test page) is still bytes.
      if (
        Object.prototype.toString.call(salt) !== "[object Uint8Array]" ||
        salt.length !== SALT_BYTES
      )
        throw new TypeError(
          `SecretHasher.hash: random must give ${String(SALT_BYTES)} bytes`
        );
      const key = derive(secret, salt, KEY_BYTES, params);
      return [
        "scrypt",
        cost,
        blockSize,
        parallelization,
        Buffer.from(salt).toString("base64"),
        key.toString("base64"),
      ].join("$");
    },
    verify: (secret: string, stored: string) => {
      if (typeof secret !== "string") return false;
      const parsed = parse(stored);
      if (parsed === null) return false;
      const actual = derive(
        secret,
        parsed.salt,
        parsed.expected.length,
        parsed
      );
      return timingSafeEqual(actual, parsed.expected);
    },
    needsRehash: (stored: string) => {
      const parsed = parse(stored);
      return (
        parsed === null ||
        parsed.cost < cost ||
        parsed.blockSize < blockSize ||
        parsed.parallelization < parallelization ||
        parsed.expected.length < KEY_BYTES
      );
    },
  });
};

export type { HashCost, SecretHasher, SecretHasherOptions };
export { createSecretHasher, DEFAULT_HASH_COST };
