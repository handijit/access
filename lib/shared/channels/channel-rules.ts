import type { PermissionRegistry } from "../permissions/permissions";

/**
 * What a channel asks of the session:
 *
 * - `open`: answered whoever sits at the program, even signed out or locked (the lock screen,
 *   the license, the program's facts).
 * - `read`: a signed-in, unlocked user holding every listed permission; the answer then goes
 *   through the host's redaction. A locked session reads nothing: whoever finds the program
 *   locked must not list what the user behind the lock may see.
 * - `write`: a signed-in, unlocked user holding every listed permission.
 */
type Access = "open" | "read" | "write";

/** A channel's requirement: its access and the permissions it needs. */
type Requirement = {
  readonly access: Access;
  readonly permissions: readonly string[];
};

/**
 * A channel's rule: a requirement, or a function of the call's input and the facts the host
 * looked up for it (the kind of the document an id names) that returns one.
 */
type ChannelRule<Facts extends object = Record<string, unknown>> =
  Requirement | ((input: unknown, facts: Partial<Facts>) => Requirement);

/** Which channels a contract has that the rules do not decide, and the other way round. */
type ChannelCoverage = {
  /** True when every channel is decided and every rule names a channel. */
  complete: boolean;
  /** Channels of the contract without a rule: a new channel nobody classified. */
  unclassified: string[];
  /** Rules for channels the contract does not have: a channel renamed or removed. */
  unknown: string[];
};

/** Options of `coverage` and `assertChannelCoverage`. */
type CoverageOptions = {
  /** Channels another package guards (the subscription's, the updater's): names or patterns. */
  ignore?: readonly (string | RegExp)[];
};

/** Every channel's rule, decided in one place (`defineChannelRules`). */
type ChannelRules<
  Channel extends string = string,
  Facts extends object = Record<string, unknown>,
> = {
  /** The channels the rules decide, in the order they were written. */
  readonly channels: readonly Channel[];
  /** Whether a rule decides `channel`. */
  has: (channel: string) => channel is Channel;
  /**
   * The requirement of a call; null for a channel no rule decides (another package's). A rule
   * function's answer is checked: a permission the registry does not know throws `TypeError`.
   */
  requirementFor: (
    channel: string,
    input?: unknown,
    facts?: Partial<Facts>
  ) => Requirement | null;
  /** Compares the rules with a contract's channels. */
  coverage: (
    channels: Iterable<string>,
    options?: CoverageOptions
  ) => ChannelCoverage;
};

const freeze = (access: Access, permissions: readonly string[]): Requirement =>
  Object.freeze({ access, permissions: Object.freeze([...permissions]) });

/** Answered for anyone, signed in or not, locked or not. */
const open: Requirement = /* @__PURE__ */ freeze("open", []);

/** Needs a signed-in, unlocked user with every one of `permissions`; the answer is redacted. */
const read = (...permissions: string[]): Requirement =>
  freeze("read", permissions);

/** Needs a signed-in, unlocked user with every one of `permissions`. */
const write = (...permissions: string[]): Requirement =>
  freeze("write", permissions);

const ACCESSES: ReadonlySet<string> = new Set<Access>([
  "open",
  "read",
  "write",
]);

const checkRequirement = (
  registry: PermissionRegistry,
  channel: string,
  requirement: Requirement
): Requirement => {
  if (
    typeof requirement !== "object" ||
    requirement === null ||
    !ACCESSES.has(requirement.access) ||
    !Array.isArray(requirement.permissions)
  )
    throw new TypeError(
      `defineChannelRules: ${channel} needs a requirement made with open, read or write`
    );
  for (const permission of requirement.permissions)
    if (!registry.has(permission))
      throw new TypeError(
        `defineChannelRules: ${channel} names ${JSON.stringify(permission)}, which the permission registry does not declare`
      );
  if (requirement.access === "open" && requirement.permissions.length > 0)
    throw new TypeError(
      `defineChannelRules: ${channel} is open, so it needs no permission`
    );
  return requirement;
};

const matches = (
  channel: string,
  ignore: readonly (string | RegExp)[]
): boolean =>
  ignore.some((pattern) =>
    typeof pattern === "string" ? pattern === channel : pattern.test(channel)
  );

/**
 * Which permission each channel needs, decided in one place. `rules` is typed over the
 * contract's channels (`Record<keyof typeof contract.invoke, ChannelRule>`), so a new channel
 * does not compile until it has a decision; `coverage` and `assertChannelCoverage` check the
 * same at run time in the host's tests. Every permission a rule names must be in `permissions`
 * (else `TypeError`).
 */
const defineChannelRules = <
  Channel extends string,
  Facts extends object = Record<string, unknown>,
>(
  permissions: PermissionRegistry,
  rules: Readonly<Record<Channel, ChannelRule<Facts>>>
): ChannelRules<Channel, Facts> => {
  if (typeof rules !== "object" || rules === null)
    throw new TypeError("defineChannelRules: expected a record of rules");
  const table = new Map<string, ChannelRule<Facts>>();
  for (const [channel, rule] of Object.entries(rules) as [
    string,
    ChannelRule<Facts>,
  ][]) {
    if (typeof rule !== "function")
      checkRequirement(permissions, channel, rule);
    table.set(channel, rule);
  }
  const channels = Object.freeze([...table.keys()]) as readonly Channel[];
  const has = (channel: string): channel is Channel => table.has(channel);
  return Object.freeze({
    channels,
    has,
    requirementFor: (channel, input, facts = {}) => {
      const rule = table.get(channel);
      if (rule === undefined) return null;
      return typeof rule === "function"
        ? checkRequirement(permissions, channel, rule(input, facts))
        : rule;
    },
    coverage: (contract, { ignore = [] } = {}) => {
      const wanted = new Set(
        [...contract].filter((channel) => !matches(channel, ignore))
      );
      const unclassified = [...wanted].filter((channel) => !has(channel));
      const unknown = channels.filter(
        (channel) => !wanted.has(channel) && !matches(channel, ignore)
      );
      return {
        complete: unclassified.length === 0 && unknown.length === 0,
        unclassified,
        unknown,
      };
    },
  });
};

/**
 * The completeness test of a host: throws an `Error` naming every channel of the contract
 * without a rule and every rule without a channel. Call it from a test with the contract's
 * channels (`Object.keys(contract.invoke)`); it works under any test runner.
 */
const assertChannelCoverage = (
  rules: Pick<ChannelRules, "coverage">,
  channels: Iterable<string>,
  options: CoverageOptions = {}
): void => {
  const { complete, unclassified, unknown } = rules.coverage(channels, options);
  if (complete) return;
  const lines = [
    ...(unclassified.length === 0
      ? []
      : [`channels without a rule: ${unclassified.join(", ")}`]),
    ...(unknown.length === 0
      ? []
      : [`rules for channels the contract lacks: ${unknown.join(", ")}`]),
  ];
  throw new Error(
    `assertChannelCoverage: every channel needs exactly one rule; ${lines.join("; ")}`
  );
};

export type {
  Access,
  ChannelCoverage,
  ChannelRule,
  ChannelRules,
  CoverageOptions,
  Requirement,
};
export { assertChannelCoverage, defineChannelRules, open, read, write };
