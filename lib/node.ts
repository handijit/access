// The Node entry: the PIN and password hasher on node:crypto (the data process, main).

export type {
  HashCost,
  SecretHasher,
  SecretHasherOptions,
} from "./node/secret-hash";
export { createSecretHasher, DEFAULT_HASH_COST } from "./node/secret-hash";
