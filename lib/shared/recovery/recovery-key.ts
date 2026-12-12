/**
 * The recovery key's letters: Crockford's base 32 (no I, L, O, U), so a key read off paper is
 * not mistyped between look-alikes. 30 letters carry 150 random bits.
 */
const RECOVERY_KEY_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** The letters of a recovery key, without its dashes. */
const RECOVERY_KEY_LETTERS = 30;

const GROUP = 5;

/** Options of `newRecoveryKey`. */
type RecoveryKeyOptions = {
  /** Fills a buffer with random bytes; default the platform's `crypto.getRandomValues`. */
  random?: (bytes: Uint8Array<ArrayBuffer>) => void;
};

/**
 * A new recovery key in groups of five: `7K3QD-…` (35 characters with the dashes). Each letter
 * is the low five bits of a random byte; 256 is a multiple of 32, so every letter is equally
 * likely.
 */
const newRecoveryKey = ({
  random = (bytes) => {
    globalThis.crypto.getRandomValues(bytes);
  },
}: RecoveryKeyOptions = {}): string => {
  const bytes = new Uint8Array(RECOVERY_KEY_LETTERS);
  random(bytes);
  let key = "";
  for (let index = 0; index < RECOVERY_KEY_LETTERS; index += 1) {
    if (index > 0 && index % GROUP === 0) key += "-";
    key += RECOVERY_KEY_ALPHABET[(bytes[index] as number) & 31];
  }
  return key;
};

const SEPARATORS = /[\s-]/g;
const ZERO_LOOK_ALIKES = /O/g;
// İ is the capital of i on a Turkish keyboard (Shift+i); ı upper-cases to I.
const ONE_LOOK_ALIKES = /[IİL]/g;

/**
 * A typed key as it is hashed: capitals, no dashes or spaces, and the look-alikes read as the
 * alphabet means them (O is 0; I, İ and L are 1). Null when it cannot be a key at all.
 */
const normalizeRecoveryKey = (typed: string): string | null => {
  if (typeof typed !== "string") return null;
  const letters = typed
    .toUpperCase()
    .replace(SEPARATORS, "")
    .replace(ZERO_LOOK_ALIKES, "0")
    .replace(ONE_LOOK_ALIKES, "1");
  if (letters.length !== RECOVERY_KEY_LETTERS) return null;
  for (const letter of letters)
    if (!RECOVERY_KEY_ALPHABET.includes(letter)) return null;
  return letters;
};

export type { RecoveryKeyOptions };
export {
  newRecoveryKey,
  normalizeRecoveryKey,
  RECOVERY_KEY_ALPHABET,
  RECOVERY_KEY_LETTERS,
};
