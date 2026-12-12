import { defineTable, schemaTable } from "@handijitcom/data";

const PREFIX = "access_";

// The module's tables as `@handijitcom/data`'s table registry knows them (ORTAK §2, §3): the
// class of each, its columns with their types, the local columns of a user (the secret's hash,
// the throttle and the recovery key stay on this computer) and the business keys a sync
// collision renames. The store, the sync and the export archive read these declarations;
// `ACCESS_SCHEMA_SQL` makes the same tables.

const role = defineTable({
  name: "access_role",
  prefix: PREFIX,
  class: "main",
  columns: {
    builtin: { type: "text", nullable: true },
    name: { type: "text", specName: "ad" },
    name_key: { type: "text", businessKey: "name" },
    description: { type: "text", specName: "aciklama" },
    all_permissions: { type: "boolean" },
    limited_dimensions: { type: "json" },
  },
  description:
    "A role: its name, unique among live roles; a built-in role's key; the administrator's every permission; the scope dimensions its users reach only their own records of.",
});

const roleGrant = defineTable({
  name: "access_role_grant",
  prefix: PREFIX,
  class: "main",
  columns: {
    role_id: { type: "id", references: "access_role" },
    permission: { type: "text", specName: "yetkiler" },
  },
  description:
    "One permission of a role; its id derives from the role and the permission, so two computers granting it make one row.",
});

const user = defineTable({
  name: "access_user",
  prefix: PREFIX,
  class: "main",
  columns: {
    name: { type: "text", specName: "ad" },
    code: { type: "text", specName: "kod" },
    code_key: { type: "text", businessKey: "code" },
    role_id: { type: "id", references: "access_role", specName: "rol_id" },
    secret_kind: { type: "text" },
    status: { type: "text", specName: "etkin" },
    secret_hash: {
      type: "text",
      nullable: true,
      local: true,
      specName: "parola_ozeti",
    },
    failed_attempts: { type: "integer", local: true },
    locked_until: {
      type: "instant",
      nullable: true,
      local: true,
      specName: "kilitli",
    },
    last_sign_in_at: {
      type: "instant",
      nullable: true,
      local: true,
      specName: "son_giris",
    },
    recovery_key_hash: { type: "text", nullable: true, local: true },
  },
  description:
    "A user: name, short code (unique among live users), role, PIN or password and status; the secret's hash, the throttle and the recovery key are local.",
});

const unit = defineTable({
  name: "access_unit",
  prefix: PREFIX,
  class: "main",
  columns: {
    kind: { type: "text" },
    name: { type: "text", specName: "ad" },
    name_key: { type: "text", businessKey: "name" },
    status: { type: "text", specName: "etkin" },
  },
  description:
    "A unit that is only a scope (a branch, a sales channel): its kind (the scope dimension's key), its name, unique among the kind's live units, and its status.",
});

const scopeAssignment = defineTable({
  name: "access_scope_assignment",
  prefix: PREFIX,
  class: "main",
  columns: {
    user_id: {
      type: "id",
      references: "access_user",
      specName: "kullanici_id",
    },
    dimension: { type: "text" },
    value_type: { type: "text" },
    value_id: { type: "id", specName: "tesis_id, birim_id" },
  },
  description:
    "A record of a scope dimension a user is limited to; its id derives from the user, the dimension and the record.",
});

const periodLock = defineTable({
  name: "access_period_lock",
  prefix: PREFIX,
  class: "main",
  columns: {
    domain: { type: "text" },
    locked_through: { type: "date" },
    reason: { type: "text" },
  },
  description:
    "A period lock: records of the domain (a package's short name, or * for all) dated on or before the day are closed; one row per domain.",
});

const attempt = defineTable({
  name: "access_attempt",
  prefix: PREFIX,
  class: "auxiliary",
  key: ["purpose"],
  columns: {
    purpose: { type: "text" },
    failed_attempts: { type: "integer" },
    locked_until: { type: "instant", nullable: true },
  },
  description:
    "Wrong tries counted on this computer that belong to no user: recovery keys, the opening and the administrator password.",
});

const secret = defineTable({
  name: "access_secret",
  prefix: PREFIX,
  class: "auxiliary",
  key: ["purpose"],
  columns: {
    purpose: { type: "text" },
    secret_hash: { type: "text" },
    updated_at: { type: "instant" },
  },
  description:
    "The computer's own passwords that belong to no user: the opening password and the administrator password, as scrypt hashes; never synced.",
});

/** The module's tables, by role, in the order a sync applies them. */
const ACCESS_TABLES = Object.freeze({
  role,
  roleGrant,
  user,
  unit,
  scopeAssignment,
  periodLock,
  attempt,
  secret,
  schema: schemaTable(PREFIX),
});

export { ACCESS_TABLES };
