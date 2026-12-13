# @handijitcom/access

[![npm version](https://img.shields.io/npm/v/@handijitcom/access.svg)](https://www.npmjs.com/package/@handijitcom/access)
[![npm downloads](https://img.shields.io/npm/dm/@handijitcom/access.svg)](https://www.npmjs.com/package/@handijitcom/access)
[![license](https://img.shields.io/npm/l/@handijitcom/access.svg)](./LICENSE)

Local users, roles and permissions for Han Dijit's desktop programs, on `@handijitcom/data`'s
contract layer: a **permission registry** each package declares its keys in; the
**classification of every channel** (open, read, write and the permissions it needs) with a
completeness check a program's tests run against its IPC contract; the **verdict** of the guard;
**scrypt** PIN and password hashes; **sign-in throttling**; the **session** of one screen with
its lock and idle lock; the administrator's **recovery key**; **scope assignments** (a user
limited to some branches or warehouses), the **scope units** no other package keeps, and roles
that **limit their users to their own records**; the computer's **opening password** and the
**administrator password** that confirms a delete for a few minutes; the **period lock** as a
write hook of data's store; **redaction** of the fields a role may not see; the **audit
reading** of data's journal; and the **screens** (lock, users, roles, units, period lock, audit)
on `@handijitcom/ui` 3.

- Four entries by where the code runs: pure (every process), `/node` (`node:crypto`), `/sqlite`
  (the data process), `/react` (a page). No dependency of its own; the peers are Han Dijit's.
- Refusals in the codes every package shares (ORTAK §10): `AccessError` is data's
  `ServiceError` (`INVALID`, `NOT_FOUND`, `CONFLICT` with `details.reason`, `PERIOD_LOCKED`),
  the guard's verdict is `FORBIDDEN` with its `reason`.
- 135 tests, 100 % statements, branches, functions and lines.

## Table of contents

- [Requirements](#requirements)
- [Installation](#installation)
- [Quick start](#quick-start)
- [When to use it](#when-to-use-it)
- [Tables](#tables)
- [API reference](#api-reference)
- [Guides](#guides)
- [Semantics](#semantics)
- [Bundle size](#bundle-size)
- [TypeScript](#typescript)
- [FAQ and troubleshooting](#faq-and-troubleshooting)
- [Migrating from @handijit/access](#migrating-from-handijitaccess)
- [Contributing](#contributing)
- [Releasing](#releasing)
- [License](#license)

## Requirements

- Node.js 24 or later; the store runs where `node:sqlite` does (the data process, Electron's
  main or utility process).
- Peers: `@handijitcom/data` ^2, `@handijitcom/app-kit` ^1 and `@handijitcom/tr` ^1.1; the react
  entry also `@handijitcom/ui` ^3.20, `@handijitcom/date` ^1 and React 19.

| Entry                        | Runs in                   | Needs                                   |
| ---------------------------- | ------------------------- | --------------------------------------- |
| `@handijitcom/access`        | every process             | `app-kit`, `data`                       |
| `@handijitcom/access/node`   | Node (main, data process) | `node:crypto`                           |
| `@handijitcom/access/sqlite` | the data process          | `data`, `tr`, the pure and node entries |
| `@handijitcom/access/react`  | a page                    | React, `ui`, `app-kit`, `date`          |

## Installation

```sh
npm install @handijitcom/access @handijitcom/data @handijitcom/app-kit @handijitcom/tr
# for the screens
npm install @handijitcom/ui @handijitcom/date react react-dom
```

## Quick start

The module's tables are migrated by a step of the host's migration chain, after data's own; the
store works over the host's data context; the session lives in the main process.

```ts
import { DatabaseSync } from "node:sqlite";

import { createDataContext, migrateDataTables } from "@handijitcom/data/sqlite";
import {
  ACCESS_PERMISSIONS,
  createAccessSession,
  defineChannelRules,
  definePermissions,
  mergePermissions,
  open,
  read,
  write,
} from "@handijitcom/access";
import {
  builtinRoleId,
  createAccessStore,
  createPeriodLockGuard,
  migrateAccessSchema,
} from "@handijitcom/access/sqlite";

// The program's permissions: the package's own and its engine's (ORTAK §10).
const permissions = mergePermissions(
  ACCESS_PERMISSIONS,
  definePermissions([
    {
      key: "service.workorder.read",
      label: "İş emirlerini görme",
      group: "Servis",
    },
    { key: "service.workorder.write", label: "İş emri yazma", group: "Servis" },
  ])
);

const db = new DatabaseSync("veri.db");
migrateDataTables(db);
migrateAccessSchema(db);
// The journal names the session's user; the session is made below.
let signedIn: () => string | null = () => null;
const data = createDataContext(db, {
  actor: () => signedIn(),
  beforeWrite: createPeriodLockGuard(db, {
    tables: { workorder_work_order: "completed_on" },
  }),
});
const access = createAccessStore(data, {
  permissions,
  roles: [
    {
      key: "technician",
      name: "Teknisyen",
      permissions: ["service.workorder.read"],
    },
  ],
});
access.roles.ensureBuiltins();

// The first user: an active administrator with a password.
access.users.save({
  name: "Ayşe Yılmaz",
  code: "AYSE",
  roleId: builtinRoleId("admin"),
  secretKind: "password",
  secret: "uzun-bir-parola",
});

// Every channel of the program's contract, decided in one place.
const rules = defineChannelRules(permissions, {
  "settings:get": open,
  "workorder:list": read("service.workorder.read"),
  "workorder:save": write("service.workorder.write"),
});

const session = createAccessSession({
  calls: { verify: access.signIn, load: access.session },
  idleMinutes: 10,
  permissions,
});
signedIn = session.actorId;
// Until the users are read, the session refuses every guarded call (it fails closed).
session.check(rules.requirementFor("workorder:list")); // { ok: false, code: "FORBIDDEN", reason: "signed_out", … }
await session.refresh();
await session.signIn({ code: "ayse", secret: "uzun-bir-parola" });
session.check(rules.requirementFor("workorder:save")); // { ok: true }
session.can("service.workorder.write"); // true: app-kit's RecordScreen `can`
session.lock();
session.check(rules.requirementFor("workorder:list")); // { ok: false, code: "FORBIDDEN", reason: "locked", … }
```

For an engine's migration chain, `ACCESS_MODULE` (same entry) declares the module as
`@handijitcom/engine-kit`'s `defineEngineModule` takes it: `access`, layer `infrastructure`, its
tables and steps, nothing before it but `data` and `enginekit`.

## When to use it

- A desktop program that has users: the lock screen, the users and roles screens, the guard in
  front of every IPC channel, the journal's author, the period lock, the audit screen.
- An engine that merges its packages' permissions and scope dimensions and gives the program
  ready roles (ORTAK §10: users and roles are local, `access`).
- **Not** for the Han Dijit account, the trial, the license or the subscription
  (`@handijitcom/subscription`), nor for the journal itself (`@handijitcom/data`), nor for data
  encryption: there is none (ORTAK §9). The PIN and password hashes here are what a sign-in
  checks, never a key to the data.

## Tables

Every table starts with `access_` (ORTAK §2) and is declared in `ACCESS_TABLES` (register them
with data's `createTableRegistry` after `DATA_TABLES`).

| Table                     | Class     | Synced | What it holds                                                                                                                 |
| ------------------------- | --------- | ------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `access_role`             | main      | yes    | A role: name (unique among live roles), a built-in role's key, the administrator's every permission, the dimensions it limits |
| `access_role_grant`       | main      | yes    | One permission of a role; its id is fixed by the role and the permission                                                      |
| `access_user`             | main      | yes    | A user: name, short code (unique among live users), role, PIN or password, status; five local columns                         |
| `access_unit`             | main      | yes    | A unit that is only a scope (a branch, a sales channel): kind (the dimension), name, status                                   |
| `access_scope_assignment` | main      | yes    | A record of a scope dimension a user is limited to; its id is fixed by the user, dimension, record                            |
| `access_period_lock`      | main      | yes    | A period lock per domain (`*` or a package's short name)                                                                      |
| `access_attempt`          | auxiliary | no     | Wrong tries that belong to no user: recovery keys, the opening and the administrator password                                 |
| `access_secret`           | auxiliary | no     | The computer's opening password and administrator password (scrypt hashes)                                                    |
| `access_schema`           | auxiliary | no     | The tables' version (`migrateAccessSchema`)                                                                                   |

Local columns of `access_user` (written by this computer only, never synced or exported, never
moving `version`): `secret_hash`, `failed_attempts`, `locked_until`, `last_sign_in_at`,
`recovery_key_hash`. A user synced from another computer has no secret here and sets one with
`claimSecret`. No hash ever reaches data's journal: the store writes those columns with its own
statements and journals only the event.

## API reference

### Pure (`@handijitcom/access`)

| Export                                                                                                                                         | What it does                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `definePermissions(specs)`, `mergePermissions(...registries)`, `isPermissionKey`                                                               | A frozen registry of `{ key, label, group? }` in screen order: `keys`, `has`, `get`, `label`, `list`, `groups`, `order(keys)`. A key twice, out of form or without a label throws `TypeError`.                                         |
| `ACCESS_PERMISSIONS`, `USERS_PERMISSION`, `AUDIT_PERMISSION`, `PERIOD_LOCK_PERMISSION`                                                         | The package's own keys: `access.users.write`, `access.audit.read`, `access.period-lock.write`.                                                                                                                                         |
| `open`, `read(...permissions)`, `write(...permissions)`                                                                                        | A channel's requirement. A locked session reads nothing; `read` answers go through redaction.                                                                                                                                          |
| `defineChannelRules(permissions, rules)`, `assertChannelCoverage(rules, channels, { ignore })`                                                 | Every channel's rule (a requirement or `(input, facts) => requirement`): `channels`, `has`, `requirementFor`, `coverage`. The coverage check throws naming every channel without a rule and every rule without a channel.              |
| `authorize(requirement, view, { permissions, texts })`                                                                                         | `{ ok: true }` or `{ ok: false, code: "FORBIDDEN", reason, message, missing }`, `reason` one of `signed_out`, `locked`, `missing_permission`. Users off, open or undecided channels go through.                                        |
| `defineScopeDimensions`, `mergeScopeDimensions`, `ACCESS_UNIT_TYPE`                                                                            | Scope dimensions `{ key, label, valueType: "<short name>.<entity>" }`; `ACCESS_UNIT_TYPE` (`access.unit`) for a unit access keeps itself.                                                                                              |
| `toScopes`, `toSessionScopes`, `scopeAllows`, `scopeValues`, `outOfScope`, `recordInScope`, `scopeFilter`, `authorizeScope`, `authorizeRecord` | A session's scopes; a record checked in every dimension it is classified by; a list's `{ where, params }`; `out_of_scope` with the dimension's label.                                                                                  |
| `createAccessSession(options)`, `canUse(status, permission)`                                                                                   | The session of one screen: `status`, `refresh`, `signIn`, `signOut`, `lock`, `unlock`, `openProgram`, `touch`, `checkIdle`, `setIdleMinutes`, `view`, `permissions`, `scopes`, `actorId`, `check`, `can`, `checkScope`, `checkRecord`. |
| `checkSecret`, `resolveSecretPolicy`, `DEFAULT_SECRET_POLICY`, `isSecretKind`, `isUserCode`, `USER_CODE_PATTERN`                               | A PIN of 4–8 digits, a password of 8–256 characters; a code of 1–12 letters (Turkish ones too) or digits.                                                                                                                              |
| `throttleDelay`, `resolveThrottle`, `DEFAULT_THROTTLE`                                                                                         | Five tries, then 30 s doubling up to 15 minutes.                                                                                                                                                                                       |
| `newRecoveryKey`, `normalizeRecoveryKey`, `RECOVERY_KEY_ALPHABET`, `RECOVERY_KEY_LETTERS`                                                      | 30 letters of Crockford's base 32 (150 bits) in groups of five; a typed key read loosely.                                                                                                                                              |
| `lockedThrough`, `isDateLocked`, `isLockDate`, `isPeriodDomain`, `ALL_DOMAINS`                                                                 | The period lock's rule: the latest of the domain's lock and `*`'s; a day on or before it is closed.                                                                                                                                    |
| `createRedactor(rules, { permissions })`                                                                                                       | `{ permission, fields, omit? }` rules: `hiddenFields`, `redact` (blanked by type, or removed with `omit`), `restore` (hidden fields put back from the stored record).                                                                  |
| `createConfirmations({ minutes, now })`                                                                                                        | The administrator password's short-lived confirmations: `grant`, `holds`, `use`, `revoke`.                                                                                                                                             |
| `AccessError`, `isAccessError`                                                                                                                 | data's `ServiceError` with `INVALID`, `NOT_FOUND`, `CONFLICT` (`details.reason`: `admin_role`, `builtin_role`, `in_use`, `last_admin`, `self`), `PERIOD_LOCKED`.                                                                       |
| `ACCESS_TEXTS`                                                                                                                                 | Every sentence, Turkish; replaced through each `texts` option.                                                                                                                                                                         |

A credential's refusal (`CredentialRefusal`) is an answer, not a throw, so the wrong try it
counted is committed: `{ ok: false, code, reason, message, retryAfterSeconds, attemptsLeft }`.

| `code`         | `reason`                                        |
| -------------- | ----------------------------------------------- |
| `NOT_FOUND`    | `null` (no such code), `no_key`                 |
| `WRONG_STATUS` | `passive`, `no_secret`, `users_off`             |
| `INVALID`      | `wrong_secret`, `wrong_key`, `null` (policy)    |
| `BLOCKED`      | `too_many_attempts` (wait: `retryAfterSeconds`) |
| `FORBIDDEN`    | `signed_out`, `null` (not an administrator)     |
| `CONFLICT`     | `secret_set`                                    |

### Node (`@handijitcom/access/node`)

| Export                                                             | What it does                                                                                                                                                                    |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createSecretHasher({ cost, blockSize, parallelization, random })` | `hash(secret)` → `scrypt$N$r$p$<salt>$<hash>` (16-byte salt, 32-byte key, NFC), `verify` (timing-safe; a malformed or out-of-bounds stored value never matches), `needsRehash`. |
| `DEFAULT_HASH_COST`                                                | N = 2^15, r = 8, p = 3: one of the OWASP Password Storage Cheat Sheet's scrypt settings, at 32 MiB.                                                                             |

### SQLite (`@handijitcom/access/sqlite`)

| Export                                                                                                          | What it does                                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `migrateAccessSchema(db, { transaction })`, `accessSchemaVersion`, `ACCESS_SCHEMA_VERSION`, `ACCESS_SCHEMA_SQL` | The module migration (data's `migrateModule`, version in `access_schema`, one step). Run it after `migrateDataTables`.                                                 |
| `ACCESS_TABLES`                                                                                                 | The table declarations.                                                                                                                                                |
| `createAccessStore(data, options)`                                                                              | The store: `roles`, `users`, `units`, `periods`, `recovery`, `opening`, `adminPassword`, `audit`, `session`, `signIn`, `changeOwnSecret`, `claimSecret`, `disableAll`. |
| `builtinRoleId(key)`, `ADMIN_ROLE_KEY`                                                                          | The id of a built-in role, the same in every file.                                                                                                                     |
| `createPeriodLockGuard(db, { tables, texts })`                                                                  | The period lock's write hook for `createDataContext`'s `beforeWrite`.                                                                                                  |

Options of `createAccessStore`: `permissions` (required), `roles` (ready roles besides the
administrator: `{ key, name, description?, permissions, limitedDimensions? }`), `dimensions`,
`policy`, `throttle`, `hasher` (default `createSecretHasher()`), `texts`, `confirmMinutes`
(1–60, default 5).

### React (`@handijitcom/access/react`)

| Export                                                                                                         | What it does                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `AccessProvider({ client, permissions, dimensions, scopeOptions, domains, tableLabel, eventLabel, timeZone })` | Gives the screens the host's `AccessClient` (the session and the store over the preload bridge), the registries and the time zone. |
| `AccessTextsProvider`, `useAccessTexts`, `ACCESS_SCREEN_TEXTS`, `useAccess`                                    | The screens' Turkish words, replaceable (app-kit's text pattern).                                                                  |
| `LockScreen({ onOpen })`                                                                                       | Opening password, tiles, PIN or password, unlock, another user, the claim on a new computer, the recovery with the key.            |
| `UsersScreen`, `UserDialog`, `ScopeEditor`                                                                     | Users with their role, status, secret on this computer, last sign-in and scopes; removal; an administrator's recovery key.         |
| `RolesScreen`, `RoleDialog`                                                                                    | Roles with their permissions by group and limited dimensions; the administrator read-only.                                         |
| `UnitsScreen`, `PeriodLockScreen`, `AuditScreen`                                                               | Scope units per kind; period locks (lock, move, lift); the journal by user, role, table and day, paged, with the chain's check.    |
| `RecoveryKeyDialog`, `AdminPasswordDialog`                                                                     | The key shown once; the administrator password for a confirmation.                                                                 |

Import `@handijitcom/access/styles.css` once, after `@handijitcom/ui`'s and `@handijitcom/app-kit`'s
stylesheets. A page passes app-kit's `RecordScreen` the status it holds:
`can={(key) => canUse(status, key)}`.

## Guides

### The guard in front of every channel

The main process reads the users once before the first window opens, asks the session before it
forwards a call, and redacts what goes back:

```ts
const redactor = createRedactor(
  [{ permission: "stock.cost.read", fields: ["unitCost4", "valueKurus"] }],
  { permissions }
);

ipcMain.handle(channel, async (_event, input) => {
  const verdict = session.check(rules.requirementFor(channel, input));
  if (!verdict.ok)
    return {
      ok: false,
      code: verdict.code,
      reason: verdict.reason,
      message: verdict.message,
    };
  const answer = await dataClient.call(channel, input);
  return redactor.redact(answer, session.permissions());
});
```

A save from a user who could not see a field keeps the stored value:
`redactor.restore(input, storedRecord, session.permissions())`. A field that must not leave the
channel at all takes `omit: true`. The program's tests run the completeness check:
`assertChannelCoverage(rules, Object.keys(contract.invoke), { ignore: [/^updater:/] })`.

### Users on, users off

Users are off while no user is active: everything is allowed and nothing is hidden. The first
user must be an active administrator with a password. `disableAll` (an administrator, with their
password) makes every active user passive; making an administrator active again with a new
password turns users back on.

### A new computer

Users, roles, units and scopes travel with a sync; their secrets do not. On a computer where no
active user has a secret, an administrator sets the first password (`claimSecret({ code,
secret })`); every later user sets their own with an administrator's approval (`approver: {
code, secret }`, counted as a sign-in). The claim is journaled (`access.secret_claimed`).

### The recovery key

`recovery.create({ userId })` answers a 30-letter key once (a new key in place of the old asks
the administrator's password); only its scrypt hash stays, on this computer.
`recovery.recover({ userId, key, secret })` sets a new password offline and spends the key. Wrong
keys count for the installation, whichever administrator they name.

### Period locks

`periods.lock({ domain: "workorder", through: "2026-10-31" })` closes every `workorder_*` record
dated on or before 31 October; `domain: "*"` closes every package's. The hook refuses an insert,
a change, a soft delete or a restore whose day (before or after the change) is closed
(`PERIOD_LOCKED`). Writing a reversing row's bond on a closed row stays allowed.

### Scope units and record-level scope

A dimension whose records belong to another package names that package's type (`{ key:
"warehouse", label: "Depo", valueType: "stock.warehouse" }`): access stores only the assignment.
A unit that is only a scope is access's own (`valueType: ACCESS_UNIT_TYPE`,
`units.save({ kind: "branch", name: "Kadıköy" })`). A role can limit its users in a dimension to
the records assigned to them (`limitedDimensions: ["technician"]`); without an assignment they
reach nothing of it. Check a record with `session.checkRecord({ branch, technician })` and limit
a list with `scopeFilter(session.scopes(), { branch: "branch_id" })`.

### Opening and administrator passwords

`opening.set({ password })` makes the program ask for it before it opens: the session refuses
every guarded call as `locked` until `session.openProgram(password)` (pass `calls.open:
store.opening.verify`). `adminPassword.verify({ password, purpose: "records.delete" })` answers
until when the confirmation holds; the main process keeps it with
`createConfirmations().grant(purpose, expiresAt)`, and a session given those confirmations
forgets them on a sign-out, a lock, a sign-in and a user change.

## Semantics

| Topic         | Rule                                                                                                                                                                                |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Users on      | At least one live user is `active`. With users off, `authorize` lets everything through and `redact` hides nothing.                                                                 |
| Administrator | A role with `all_permissions`: every permission, present and future; it cannot be changed or removed, and the last active administrator cannot be demoted, made passive or removed. |
| Permissions   | A role keeps the keys the registry knows, in its order; a key a newer version wrote is kept in the file and not granted.                                                            |
| Codes         | Unique among live users after Turkish folding (`uniqueKey`); a removed user's code is free again.                                                                                   |
| Secrets       | scrypt with a random salt; the cost travels with the hash; a lower-cost hash is made again after a right secret; NFC before hashing.                                                |
| Throttle      | Five wrong tries, then 30 s, 60 s, 120 s … up to 15 minutes; even the right secret waits. A right secret clears the count.                                                          |
| Removal       | Soft delete; the user's scope assignments go with it and their secret and recovery key are cleared. Nobody removes themselves.                                                      |
| Session       | Kept in the main process, never persisted; refuses every guarded call until the first successful refresh; a refresh drops a user gone, passive or of another code.                  |
| Journal       | Every record write: data's journal entry with the signed-in user. Sign-ins, wrong tries, secret changes, claims, users off and recovery: `op = 'event'` entries, never a secret.    |

## Bundle size

| File               | Gzip    |
| ------------------ | ------- |
| `build/index.mjs`  | 14.6 kB |
| `build/node.mjs`   | 1.9 kB  |
| `build/sqlite.mjs` | 17.5 kB |
| `build/react.mjs`  | 12.9 kB |
| `build/styles.css` | 0.7 kB  |

Unminified (the program's bundler minifies); `npm run size` prints the current figures and fails
over the budgets.

## TypeScript

Written in TypeScript, shipped with `.d.ts` and `.d.mts` per entry. `defineChannelRules` is typed
over the channel names, so a new channel of the contract fails to compile until it has a rule.

## FAQ and troubleshooting

- **A custom PIN rule shows the default sentence?** `policy` changes the rule; change the
  sentence with `texts: { secret: { pin: "…" } }`.
- **Why do a user's wrong tries not reach the other computers?** The throttle is a local column:
  each computer protects its own keyboard.
- **Where are the LAN screens' sessions, record-level privacy and the view log?** Out of this
  version (the service engine's appendix A): see the migration table.

## Migrating from @handijit/access

| 0.1.2                                                         | 1.0.0                                                                                  |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `@handijit/access`                                            | `@handijitcom/access`                                                                  |
| `access.users`, `access.audit`, `access.period-lock`          | `access.users.write`, `access.audit.read`, `access.period-lock.write`                  |
| `AccessError` `LAST_ADMIN`, `SELF`                            | `CONFLICT` with `details.reason` `last_admin`, `self`                                  |
| verdict `SIGNED_OUT`, `LOCKED`, `FORBIDDEN`, `OUT_OF_SCOPE`   | `FORBIDDEN` with `reason` `signed_out`, `locked`, `missing_permission`, `out_of_scope` |
| credential `PASSIVE`, `NO_SECRET`, `USERS_OFF`                | `WRONG_STATUS` with that `reason`                                                      |
| credential `WRONG_SECRET`, `WRONG_KEY`, `THROTTLED`, `NO_KEY` | `INVALID`, `INVALID`, `BLOCKED` (`too_many_attempts`), `NOT_FOUND` with that `reason`  |
| `ACCESS_SCHEMA_V1_SQL`, `ACCESS_SCHEMA_V2_SQL`                | `ACCESS_SCHEMA_SQL` (one step)                                                         |
| `deviceId` of the session and the store                       | removed (no LAN screens in this version)                                               |
| `createRecordPrivacy`, `createViewLog`, `journalViews`        | removed                                                                                |

## Contributing

```sh
npm install
npm run verify   # lint, architecture, typecheck, tests (100 % coverage), build, build checks, size, publint, attw, smoke
```

## Releasing

Update `CHANGELOG.md`, bump the version, push to `master`: the publish workflow verifies the
package again, publishes it with provenance, tags `v<version>` and creates the GitHub Release.

## License

[MIT](./LICENSE)
