import type { PermissionRegistry } from "../permissions/permissions";

/** Fields only a holder of `permission` may see (costs, prices, a salary). */
type RedactionRule = {
  permission: string;
  /** Property names, at any depth of an answer: `avgCost4`, `unitPrice`. */
  fields: readonly string[];
  /**
   * True when a field must leave the answer altogether instead of being blanked: a debt shown
   * as 0 cannot be told from a real 0. `restore` puts such a field
   * back from the stored record also when the input does not carry it. Default false (blank).
   */
  omit?: boolean;
};

/** Hides and puts back the fields of `createRedactor`'s rules. */
type Redactor = {
  /** The fields a holder of `held` may not see; empty when users are off (`held` null). */
  hiddenFields: (held: ReadonlySet<string> | null) => ReadonlySet<string>;
  /**
   * The value as the holder of `held` may receive it: each hidden field, at any depth of plain
   * objects and arrays, replaced by the blank of its type (0, 0n, "", false, else null), so the
   * answer still has its shape and the screen hides the column; a field of an `omit` rule is
   * removed from the answer instead. The input is not changed; with nothing hidden it is
   * returned as it is.
   */
  redact: <T>(value: T, held: ReadonlySet<string> | null) => T;
  /**
   * An input from the holder of `held` with each hidden field put back from `stored` (the
   * record as saved, read without redaction), so editing a card never erases what its user was
   * not shown. A field of an `omit` rule is put back also when the input lacks it. Arrays of
   * records are matched by `id`; an item without a stored match keeps what was typed.
   */
  restore: <T>(
    input: T,
    stored: unknown,
    held: ReadonlySet<string> | null
  ) => T;
};

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

const blank = (value: unknown): unknown => {
  switch (typeof value) {
    case "number":
      return 0;
    case "bigint":
      return 0n;
    case "string":
      return "";
    case "boolean":
      return false;
    default:
      return null;
  }
};

/**
 * A copy of `value` with `replace` applied to the fields `hidden(key)` names, at any depth of
 * plain objects and arrays, and the fields `omitted(key)` names left out. A cycle is copied as a
 * cycle; anything else (a Date, a Map, a class instance) is kept as it is.
 */
const mapHidden = (
  value: unknown,
  hidden: (key: string) => boolean,
  omitted: (key: string) => boolean,
  replace: (current: unknown) => unknown
): unknown => {
  const seen = new Map<object, unknown>();
  const walk = (current: unknown): unknown => {
    if (Array.isArray(current)) {
      const known = seen.get(current);
      if (known !== undefined) return known;
      const copy: unknown[] = [];
      seen.set(current, copy);
      for (const item of current) copy.push(walk(item));
      return copy;
    }
    if (!isPlainObject(current)) return current;
    const known = seen.get(current);
    if (known !== undefined) return known;
    const copy: Record<string, unknown> =
      Object.getPrototypeOf(current) === null ? Object.create(null) : {};
    seen.set(current, copy);
    for (const [key, item] of Object.entries(current)) {
      if (omitted(key)) continue;
      copy[key] = hidden(key) ? replace(item) : walk(item);
    }
    return copy;
  };
  return walk(value);
};

/**
 * The redaction of an engine's answers: which fields each permission guards. Every permission
 * must be in `permissions` when given (else `TypeError`), so a misspelt key cannot leave a
 * field visible.
 */
const createRedactor = (
  rules: readonly RedactionRule[],
  { permissions }: { permissions?: PermissionRegistry } = {}
): Redactor => {
  if (!Array.isArray(rules))
    throw new TypeError("createRedactor: expected a list of rules");
  for (const rule of rules) {
    if (
      typeof rule !== "object" ||
      rule === null ||
      typeof rule.permission !== "string" ||
      !Array.isArray(rule.fields) ||
      !rule.fields.every(
        (field: unknown) => typeof field === "string" && field !== ""
      ) ||
      (rule.omit !== undefined && typeof rule.omit !== "boolean")
    )
      throw new TypeError(
        "createRedactor: each rule is { permission, fields: [names], omit?: boolean }"
      );
    if (permissions !== undefined && !permissions.has(rule.permission))
      throw new TypeError(
        `createRedactor: ${rule.permission} is not in the permission registry`
      );
  }
  const frozen = rules.map((rule) => ({
    permission: rule.permission,
    fields: [...rule.fields],
    omit: rule.omit === true,
  }));
  const NOTHING: ReadonlySet<string> = new Set();
  const hiddenBy = (
    held: ReadonlySet<string> | null,
    omitOnly: boolean
  ): ReadonlySet<string> =>
    held === null
      ? NOTHING
      : new Set(
          frozen
            .filter(
              (rule) => !held.has(rule.permission) && (!omitOnly || rule.omit)
            )
            .flatMap((rule) => rule.fields)
        );
  const hiddenFields = (held: ReadonlySet<string> | null) =>
    hiddenBy(held, false);

  // `omitted` (a subset of `hidden`) is put back also where the input lacks it.
  const restoreInto = (
    input: unknown,
    stored: unknown,
    hidden: ReadonlySet<string>,
    omitted: ReadonlySet<string>
  ): unknown => {
    if (Array.isArray(input)) {
      const before = new Map<unknown, unknown>();
      if (Array.isArray(stored))
        for (const item of stored)
          if (isPlainObject(item) && Object.hasOwn(item, "id"))
            before.set(item.id, item);
      return input.map((item) =>
        isPlainObject(item) && Object.hasOwn(item, "id") && before.has(item.id)
          ? restoreInto(item, before.get(item.id), hidden, omitted)
          : item
      );
    }
    if (!isPlainObject(input) || !isPlainObject(stored)) return input;
    const copy: Record<string, unknown> = { ...input };
    for (const [key, item] of Object.entries(input))
      copy[key] =
        hidden.has(key) && Object.hasOwn(stored, key)
          ? stored[key]
          : restoreInto(item, stored[key], hidden, omitted);
    for (const key of omitted)
      if (!Object.hasOwn(input, key) && Object.hasOwn(stored, key))
        copy[key] = stored[key];
    return copy;
  };

  return Object.freeze({
    hiddenFields,
    redact: <T>(value: T, held: ReadonlySet<string> | null): T => {
      const hidden = hiddenFields(held);
      if (hidden.size === 0) return value;
      const omitted = hiddenBy(held, true);
      return mapHidden(
        value,
        (key) => hidden.has(key),
        (key) => omitted.has(key),
        blank
      ) as T;
    },
    restore: <T>(
      input: T,
      stored: unknown,
      held: ReadonlySet<string> | null
    ): T => {
      const hidden = hiddenFields(held);
      if (hidden.size === 0) return input;
      return restoreInto(input, stored, hidden, hiddenBy(held, true)) as T;
    },
  });
};

export type { RedactionRule, Redactor };
export { createRedactor };
