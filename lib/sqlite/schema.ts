import {
  COMMON_COLUMNS_SQL,
  migrateModule,
  moduleSchemaVersion,
} from "@handijitcom/data/sqlite";
import type {
  ModuleStep,
  SqlConnection,
  Transaction,
} from "@handijitcom/data/sqlite";

import { ACCESS_TABLES } from "./tables";

/**
 * The module's tables (ORTAK §2, §3; declared in `ACCESS_TABLES`).
 *
 * - `access_role`, `access_role_grant`, `access_user`, `access_unit`,
 *   `access_scope_assignment` and `access_period_lock` are main tables with the common
 *   columns, synced: a user's id is the same on every computer, so `created_by` and the
 *   journal's `actor_user_id` resolve there.
 * - `access_role.limited_dimensions` is a JSON array of the scope dimensions a role limits its
 *   users in (a technician to their own work orders).
 * - `access_unit` is a unit that is only a scope (a branch, a sales channel): `kind` is the scope
 *   dimension's key, the name unique among the kind's live units.
 * - A user's `secret_hash`, `failed_attempts`, `locked_until`, `last_sign_in_at` and
 *   `recovery_key_hash` are local columns: never synced, so on a new computer each user sets
 *   their own PIN or password at the first sign-in.
 * - Names and codes are unique among live rows through their folded keys (`name_key`,
 *   `code_key`, `uniqueKey`), never `COLLATE NOCASE` (ORTAK §6).
 * - A grant, a scope assignment, a built-in role and a period lock have fixed ids derived from
 *   what they are, so two computers making the same one make one row.
 * - `access_attempt` and `access_secret` are auxiliary, on this computer only: the wrong tries
 *   that belong to no user, and the opening and administrator passwords as scrypt hashes.
 */
const ACCESS_SCHEMA_SQL = `
CREATE TABLE access_role (
  ${COMMON_COLUMNS_SQL},
  builtin TEXT CHECK (builtin IS NULL OR length(builtin) BETWEEN 1 AND 40),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  name_key TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  all_permissions INTEGER NOT NULL DEFAULT 0 CHECK (all_permissions IN (0, 1)),
  limited_dimensions TEXT NOT NULL DEFAULT '[]'
    CHECK (json_valid(limited_dimensions) AND json_type(limited_dimensions) = 'array')
);
CREATE UNIQUE INDEX access_role_name_idx ON access_role (name_key) WHERE deleted_at IS NULL;

CREATE TABLE access_role_grant (
  ${COMMON_COLUMNS_SQL},
  role_id TEXT NOT NULL REFERENCES access_role (id),
  permission TEXT NOT NULL CHECK (length(permission) BETWEEN 1 AND 120)
);
CREATE UNIQUE INDEX access_role_grant_idx ON access_role_grant (role_id, permission) WHERE deleted_at IS NULL;

CREATE TABLE access_user (
  ${COMMON_COLUMNS_SQL},
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  code TEXT NOT NULL CHECK (length(code) BETWEEN 1 AND 12),
  code_key TEXT NOT NULL,
  role_id TEXT NOT NULL REFERENCES access_role (id),
  secret_kind TEXT NOT NULL CHECK (secret_kind IN ('pin', 'password')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'passive')),
  secret_hash TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until TEXT,
  last_sign_in_at TEXT,
  recovery_key_hash TEXT
);
CREATE UNIQUE INDEX access_user_code_idx ON access_user (code_key) WHERE deleted_at IS NULL;
CREATE INDEX access_user_role_idx ON access_user (role_id) WHERE deleted_at IS NULL;

CREATE TABLE access_unit (
  ${COMMON_COLUMNS_SQL},
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 40),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  name_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'passive'))
);
CREATE UNIQUE INDEX access_unit_name_idx ON access_unit (kind, name_key) WHERE deleted_at IS NULL;

CREATE TABLE access_scope_assignment (
  ${COMMON_COLUMNS_SQL},
  user_id TEXT NOT NULL REFERENCES access_user (id),
  dimension TEXT NOT NULL CHECK (length(dimension) BETWEEN 1 AND 40),
  value_type TEXT NOT NULL CHECK (length(value_type) BETWEEN 3 AND 81),
  value_id TEXT NOT NULL CHECK (length(value_id) = 36)
);
CREATE UNIQUE INDEX access_scope_assignment_idx ON access_scope_assignment (user_id, dimension, value_id) WHERE deleted_at IS NULL;
CREATE INDEX access_scope_assignment_value_idx ON access_scope_assignment (value_id) WHERE deleted_at IS NULL;

CREATE TABLE access_period_lock (
  ${COMMON_COLUMNS_SQL},
  domain TEXT NOT NULL CHECK (length(domain) BETWEEN 1 AND 40),
  locked_through TEXT NOT NULL CHECK (length(locked_through) = 10),
  reason TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX access_period_lock_domain_idx ON access_period_lock (domain) WHERE deleted_at IS NULL;

CREATE TABLE access_attempt (
  purpose TEXT NOT NULL PRIMARY KEY CHECK (purpose IN ('recovery', 'opening', 'admin')),
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until TEXT
) WITHOUT ROWID;

CREATE TABLE access_secret (
  purpose TEXT NOT NULL PRIMARY KEY CHECK (purpose IN ('opening', 'admin')),
  secret_hash TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID;
`;

/** The steps, in order: one, since no file was made before 1.0.0. */
const STEPS: readonly ModuleStep[] = [ACCESS_SCHEMA_SQL];

/** The version this package's store expects. */
const ACCESS_SCHEMA_VERSION = STEPS.length;

/** Options of `migrateAccessSchema`. */
type MigrateAccessOptions = {
  /** The host's transaction helper; default savepoints, which nest in the host's transaction. */
  transaction?: Transaction;
};

/**
 * Brings the module's tables to `ACCESS_SCHEMA_VERSION` with `@handijitcom/data`'s module
 * migration (`migrateModule`, version in `access_schema`), inside one transaction. Idempotent.
 * Call it from a step of the host's migration chain after `migrateDataTables` (the store writes
 * data's journal), never on its own at start-up. A database newer than this package throws
 * data's `SchemaTooNewError` instead of being changed.
 */
const migrateAccessSchema = (
  db: SqlConnection,
  { transaction }: MigrateAccessOptions = {}
): { from: number; to: number } =>
  migrateModule(db, {
    name: "access",
    steps: STEPS,
    ...(transaction === undefined ? {} : { transaction }),
  });

/** The version of the module's tables in `db` (0: none). Reads only. */
const accessSchemaVersion = (db: SqlConnection): number =>
  moduleSchemaVersion(db, "access");

/**
 * The module as an engine's migration chain takes it (`@handijitcom/engine-kit`'s
 * `defineEngineModule`, ORTAK §8): every engine declares it from here, so its name, layer, tables
 * and steps never drift between engines. It references no other module's tables (`after` is
 * empty).
 */
const ACCESS_MODULE = Object.freeze({
  name: "access",
  layer: "infrastructure",
  tables: Object.freeze(Object.values(ACCESS_TABLES)),
  steps: STEPS,
  after: Object.freeze([]),
} as const);

export type { MigrateAccessOptions };
export {
  ACCESS_MODULE,
  ACCESS_SCHEMA_SQL,
  ACCESS_SCHEMA_VERSION,
  accessSchemaVersion,
  migrateAccessSchema,
};
