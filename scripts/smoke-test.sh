#!/bin/sh
# The gate measures the source; this measures the tarball a consumer installs. It packs the built
# package, installs the tarball into an empty project with its peers, loads every entry by its
# published name as an ES module and as CommonJS, and runs a sign-in through the store on
# node:sqlite. Run it after `npm run build`. Network access is needed for the peers.
set -e

ROOT="$(pwd)"
TARBALL="$ROOT/$(npm pack --silent | tail -n 1)"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"; rm -f "$TARBALL"' EXIT
cd "$WORK"
npm init -y >/dev/null
npm install --ignore-scripts --no-audit --no-fund --loglevel=error \
  "$TARBALL" @handijitcom/app-kit@^2.0.0 "@handijitcom/electron@^1.6.2" "@handijitcom/program-identity@^2.0.1" "@handijitcom/subscription@^1.2.1" @handijitcom/data@^2.0.0 \
  @handijitcom/date@^1.0.0 @handijitcom/decimal@^1.0.0 @handijitcom/tr@^1.1.0 \
  @handijitcom/tr-codes@^1.0.0 @handijitcom/ui@^4.0.0 @handijitcom/utils@^1.0.0 \
  react@^19.0.0 react-dom@^19.0.0 react-bootstrap-icons@^1.11.0

test -f node_modules/@handijitcom/access/build/styles.css

cat > esm.mjs <<'JS'
import { DatabaseSync } from "node:sqlite";
import { ACCESS_PERMISSIONS, canUse, createAccessSession } from "@handijitcom/access";
import { createSecretHasher } from "@handijitcom/access/node";
import { builtinRoleId, createAccessStore, migrateAccessSchema } from "@handijitcom/access/sqlite";
import { LockScreen, UsersScreen } from "@handijitcom/access/react";
import { createDataContext, migrateDataTables } from "@handijitcom/data/sqlite";

const db = new DatabaseSync(":memory:");
migrateDataTables(db);
migrateAccessSchema(db);
const store = createAccessStore(createDataContext(db), {
  permissions: ACCESS_PERMISSIONS,
  hasher: createSecretHasher({ cost: 1024 }),
});
store.roles.ensureBuiltins();
store.users.save({
  name: "Ayşe",
  code: "AYSE",
  roleId: builtinRoleId("admin"),
  secretKind: "password",
  secret: "parola123",
});
const session = createAccessSession({
  calls: { verify: store.signIn, load: store.session },
});
await session.refresh();
const signed = await session.signIn({ code: "ayse", secret: "parola123" });
if (!signed.ok || !session.can("access.users.write") || !canUse(session.status(), "access.audit.read")) {
  throw new Error("ESM: the sign-in is broken");
}
if (typeof LockScreen !== "function" || typeof UsersScreen !== "function") {
  throw new Error("ESM: the react entry is broken");
}
console.log("@handijitcom/access, /node, /sqlite, /react: ESM OK");
JS

cat > cjs.cjs <<'JS'
const { ACCESS_TEXTS, throttleDelay } = require("@handijitcom/access");
const { DEFAULT_HASH_COST } = require("@handijitcom/access/node");
const { ACCESS_SCHEMA_VERSION } = require("@handijitcom/access/sqlite");
const { ACCESS_SCREEN_TEXTS, AccessProvider } = require("@handijitcom/access/react");

if (throttleDelay(5) !== 30000 || ACCESS_TEXTS.admin.name !== "Yönetici") {
  throw new Error("CJS: the pure entry is broken");
}
if (DEFAULT_HASH_COST.cost !== 32768 || ACCESS_SCHEMA_VERSION !== 1) {
  throw new Error("CJS: the node or sqlite entry is broken");
}
if (typeof AccessProvider !== "function" || ACCESS_SCREEN_TEXTS.lock.title !== "Giriş") {
  throw new Error("CJS: the react entry is broken");
}
console.log("@handijitcom/access, /node, /sqlite, /react: CJS OK");
JS

node esm.mjs
node cjs.cjs
