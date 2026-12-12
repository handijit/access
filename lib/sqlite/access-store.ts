import type { DataContext } from "@handijitcom/data/sqlite";

import type { AccessStoreOptions } from "./context";
import { createAudit } from "./audit";
import { createContext } from "./context";
import { createCredentials } from "./credentials";
import { createPeriods } from "./periods";
import { createRoles } from "./roles";
import { createSecrets } from "./secrets";
import type { AccessStore } from "./store-types";
import { createUnits } from "./units";
import { createUsers } from "./users";

/**
 * The users, roles, scope units, sign-in, recovery, period locks, the computer's opening and
 * administrator passwords and the audit reading of one data file, over the host's data
 * context (`migrateAccessSchema` must have run). Every write goes through `@handijitcom/data`'s
 * record store (common columns, optimistic lock, soft delete, journal) except the local
 * columns of a user, which the store writes with its own statements so that no secret's hash
 * ever reaches the journal; their changes are journaled as events without the values.
 */
const createAccessStore = (
  data: DataContext,
  options: AccessStoreOptions
): AccessStore => {
  const ctx = createContext(data, options);
  const roles = createRoles(ctx);
  const units = createUnits(ctx);
  const users = createUsers(ctx, roles, units);
  const credentials = createCredentials(ctx, users);
  const secrets = createSecrets(ctx);
  return Object.freeze({
    roles: Object.freeze({
      list: roles.list,
      get: roles.get,
      save: roles.save,
      remove: roles.remove,
      ensureBuiltins: roles.ensureBuiltins,
    }),
    users: Object.freeze({
      list: users.list,
      get: users.get,
      save: users.save,
      remove: users.remove,
      setScopes: users.setScopes,
      admins: users.admins,
      isEnabled: users.isEnabled,
    }),
    units: Object.freeze({
      list: units.list,
      get: units.get,
      save: units.save,
      remove: units.remove,
    }),
    periods: Object.freeze(createPeriods(ctx)),
    recovery: Object.freeze(credentials.recovery),
    opening: Object.freeze(secrets.opening),
    adminPassword: Object.freeze(secrets.adminPassword),
    audit: Object.freeze(createAudit(ctx, data)),
    session: (userId: string | null) =>
      credentials.session(userId, secrets.opening.status().on),
    signIn: credentials.signIn,
    changeOwnSecret: credentials.changeOwnSecret,
    claimSecret: credentials.claimSecret,
    disableAll: credentials.disableAll,
  });
};

export { createAccessStore };
