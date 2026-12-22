# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.3.7] - 2026-12-22

### Fixed

- A write into a locked period is refused with days the user reads (31.12.2026), and with what to do:
  open the lock. It named an administrator, whom a program without users does not have.

## [1.3.6] - 2026-12-22

### Changed

- `@handijitcom/app-kit` 8 is accepted beside 7: nothing this package uses changed in it.

## [1.3.5] - 2026-12-22

### Fixed

- `createPeriodLockGuard` takes any connection that prepares statements, so an engine gives the guard to
  engine-kit's `createEngineDataHost({ beforeWrite })` without a cast.

## [1.3.4] - 2026-12-19

### Changed

- Works with `@handijitcom/app-kit` 7 (peer `|| ^7.0.0`): the license-key model (D43) changes only
  a program's start, frame and settings, nothing this package uses.
- The README and a doc comment name `@handijitcom/license` instead of the subscription.

## [1.3.3] - 2026-12-18

### Changed

- Works with `@handijitcom/app-kit` 6 (peer `|| ^6.0.0`): Back is now the shell's (owner, 18 Dec 2026, S1).

## [1.3.2] - 2026-12-16

### Changed

- Accepts `@handijitcom/app-kit` 5 (peer `^1.0.0 || ^2.0.0 || ^3.0.0 || ^4.0.0 || ^5.0.0`): 5 changes only the program frame
  (D41: Eklentiler in the menu, the sign-in gate), nothing this package uses.

## [1.3.1] - 2026-12-15

### Changed

- Accepts `@handijitcom/app-kit` 4 (peer `^1.0.0 || ^2.0.0 || ^3.0.0 || ^4.0.0`): 4.0 removed only the feature
  switches and the menu limit, which this package never used.

## [1.3.0] - 2026-12-15

### Changed

- Accepts `@handijitcom/app-kit` 3 (peer `^1.0.0 || ^2.0.0 || ^3.0.0`); tests run
  against it. The smoke test installs the peers at the lockfile's versions
  (`@handijitcom/config`'s `handijit-smoke-install`).

## [1.2.0] - 2026-12-15

### Changed

- Accepts the new majors; tests and the smoke test run against ui 4 and app-kit 2. Peers:
  `@handijitcom/ui` `^3.20.0 || ^4.0.0` and `@handijitcom/app-kit` `^1.0.0 || ^2.0.0`.

## [1.1.0] - 2026-12-13

### Added

- `ACCESS_MODULE` from `/sqlite`: the module (`access`) for `@handijitcom/engine-kit`'s migration
  chain, so an engine declares it without an adapter.

## [1.0.0] - 2026-12-12

First release under the `@handijitcom` scope: previously `@handijit/access` 0.1.2, unpublished
and used by no program, so the owner's decisions of 12 December 2026 are taken here instead of
in a later major: the refusal codes every package shares (ORTAK §10), permission keys in their
`<short name>.<module>.<action>` form, one schema step, `@handijitcom/ui` 3, and no part the
service engine's first version leaves out. The four entries are the same
(`@handijitcom/access`, `/node`, `/sqlite`, `/react`). An archive build and this one were run
side by side on 48,000 random calls of the pure functions and 40 random scenarios on SQLite
(4,588 store calls, names mapped); they differ only where listed below.
[The README's migration table](./README.md#migrating-from-handijitaccess) lists each change.

### Changed

- **Renamed** to `@handijitcom/access`; the entries import each other by the new name. Peers:
  `@handijitcom/app-kit` ^1, `data` ^2, `tr` ^1.1, `ui` ^3.20, and `date` ^1 for the react entry.
- **Permission keys** (ORTAK §10): `access.users` → `access.users.write`, `access.audit` →
  `access.audit.read`, `access.period-lock` → `access.period-lock.write`.
- **Refusals in the shared codes** (ORTAK §10):
  - `AccessError`'s `LAST_ADMIN` and `SELF` are `CONFLICT` with `details.reason`
    `"last_admin"` and `"self"`; every other `CONFLICT` names its reason too (`admin_role`,
    `builtin_role`, `in_use`).
  - The verdict's `SIGNED_OUT`, `LOCKED`, `FORBIDDEN` and `OUT_OF_SCOPE` are `FORBIDDEN` with
    `reason` `signed_out`, `locked`, `missing_permission` and `out_of_scope`; `RefusalCode` →
    `RefusalReason`.
  - A credential's refusal has a shared `code` and a `reason`: `PASSIVE`, `NO_SECRET` and
    `USERS_OFF` → `WRONG_STATUS`; `WRONG_SECRET`, `WRONG_KEY` → `INVALID`; `THROTTLED` →
    `BLOCKED` (`too_many_attempts`, the wait in `retryAfterSeconds`); `SIGNED_OUT` → `FORBIDDEN`; `NO_KEY` → `NOT_FOUND`; `CONFLICT` keeps its
    code with `secret_set`. The sentences are the same.
- **One schema step**: `ACCESS_SCHEMA_V1_SQL` and `ACCESS_SCHEMA_V2_SQL` → `ACCESS_SCHEMA_SQL`,
  `ACCESS_SCHEMA_VERSION` 1.
- **Fixed ids from `@handijitcom/data`'s `fixedId`** for a built-in role, a grant, a scope
  assignment and a period lock, instead of a copy of its derivation.
- `SessionUser.limitedDimensions` and `SessionInfo.opening` are always given.
- The audit screen starts a day with `@handijitcom/date`'s `zonedTimeToInstant` instead of its
  own time-zone code.
- ui 3: the active status is an `info` badge, the lock screen's title a `Heading`, every colour a
  token of ui 3's design (the stylesheet's tile is `--hd-bg-surface`).

### Added

- `AccessSession.can(permission)` and the pure `canUse(status, permission)`: what
  `@handijitcom/app-kit`'s `RecordScreen` takes as `can`.
- `AccessConflictReason`, `CredentialRefusalReason`, `RecoveryAdmin` types.

### Fixed

- The scrypt hasher gave Node a `maxmem` below what OpenSSL needs at a small cost, so a hash at
  N = 2 threw, and verifying a stored hash of a high parallelization threw instead of answering
  false.
- The hasher refused a salt from another realm's `Buffer` (a page's tests): it reads the type
  tag instead of `instanceof`.
- The users' window added the same user again when the scopes failed after a save (refused as a
  code already taken); the next try changes the user it added.
- The lock screen kept the tiles read before a claim, so going back offered the claim again; it
  reads them after the claim.
- A unit's edit title started with the kind in lower case ("şube düzenle").

### Removed

- Record-level privacy and the view log (`createRecordPrivacy`, `createViewLog`, `journalViews`
  and their types): the service engine's appendix A (D32) leaves them out.
- Paired devices (`deviceId` of the session and the store, per-device counts in
  `access_attempt`): the LAN screens are out of this version (D18). `access_attempt` counts the
  wrong tries that belong to no user, one row per purpose.
- The `contract` step (`program-tools`), the Electron smoke test and the specification-name
  mapping of the README.

[Unreleased]: https://github.com/handijit/access/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/handijit/access/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/handijit/access/releases/tag/v1.0.0
