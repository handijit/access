/**
 * A scope dimension (kapsam boyutu): a kind of record a user can be limited to (a branch, a
 * warehouse, a channel, a technician). Its values are records of the package that owns them,
 * named by their `<short name>.<entity>` type (ORTAK §2): a warehouse is `domain-stock`'s
 * (`stock.warehouse`). A unit that is only a scope (a branch, a sales channel) is access's own:
 * its type is `ACCESS_UNIT_TYPE` and its records are the store's `units` of the dimension's key.
 */
type ScopeDimensionSpec = {
  /** Lower-case letters, digits and `_`: `branch`, `warehouse`. */
  key: string;
  /** The dimension in the user's words ("Şube", "Depo"). */
  label: string;
  /**
   * The type of its values: `stock.warehouse`, `employee.employee`, a sector package's
   * `paket_lastik.rack`.
   */
  valueType: string;
};

/** A checked, frozen set of scope dimensions (`defineScopeDimensions`). */
type ScopeRegistry = {
  readonly keys: readonly string[];
  has: (key: string) => boolean;
  /** The declaration of `key`; throws `TypeError` for one never declared. */
  get: (key: string) => Readonly<ScopeDimensionSpec>;
  /** The label of `key`, or the key itself when it is not declared. */
  label: (key: string) => string;
  list: () => readonly Readonly<ScopeDimensionSpec>[];
};

/**
 * A session's scopes: per dimension the ids of the records the user is limited to. A
 * dimension without an entry is not limited. Null means users are off: nothing is limited.
 */
type Scopes = ReadonlyMap<string, ReadonlySet<string>>;

/**
 * The value type of a dimension whose records access keeps itself (`access_unit`, one kind per
 * dimension key): `{ key: "branch", label: "Şube", valueType: ACCESS_UNIT_TYPE }`.
 */
const ACCESS_UNIT_TYPE = "access.unit";

const KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;
// A package's short name has no `_`; a sector package's is `paket_<slug>` (ORTAK §2).
const TYPE_PATTERN =
  /^(?:[a-z][a-z0-9]*|paket_[a-z][a-z0-9]*)\.[a-z][a-z0-9_]*$/;
const COLUMN_PATTERN = /^[a-z_][a-z0-9_]*(?:\.[a-z_][a-z0-9_]*)?$/;

const build = (
  specs: readonly Readonly<ScopeDimensionSpec>[],
  caller: string
): ScopeRegistry => {
  const byKey = new Map<string, Readonly<ScopeDimensionSpec>>();
  for (const spec of specs) {
    if (typeof spec !== "object" || spec === null)
      throw new TypeError(`${caller}: each dimension is an object`);
    if (typeof spec.key !== "string" || !KEY_PATTERN.test(spec.key))
      throw new TypeError(
        `${caller}: a key is lower-case letters, digits and _ (starting with a letter, at most 40), received ${JSON.stringify(spec.key)}`
      );
    if (byKey.has(spec.key))
      throw new TypeError(`${caller}: ${spec.key} is declared twice`);
    if (typeof spec.label !== "string" || spec.label.trim() === "")
      throw new TypeError(`${caller}: ${spec.key} needs a label`);
    if (
      typeof spec.valueType !== "string" ||
      !TYPE_PATTERN.test(spec.valueType)
    )
      throw new TypeError(
        `${caller}: the value type of ${spec.key} is "<short name>.<entity>" (ORTAK §2), received ${JSON.stringify(spec.valueType)}`
      );
    byKey.set(
      spec.key,
      Object.freeze({
        key: spec.key,
        label: spec.label,
        valueType: spec.valueType,
      })
    );
  }
  const list = Object.freeze([...byKey.values()]);
  return Object.freeze({
    keys: Object.freeze([...byKey.keys()]),
    has: (key: string) => byKey.has(key),
    get: (key: string) => {
      const spec = byKey.get(key);
      if (spec === undefined)
        throw new TypeError(
          `ScopeRegistry: no dimension ${JSON.stringify(key)}`
        );
      return spec;
    },
    label: (key: string) => byKey.get(key)?.label ?? key,
    list: () => list,
  });
};

/**
 * Checks and freezes the scope dimensions a package offers (a key twice, a key or value type
 * out of form, a missing label throws `TypeError`). The packages that own the values declare
 * them; the engine merges them with `mergeScopeDimensions` for the store.
 */
const defineScopeDimensions = (
  specs: readonly ScopeDimensionSpec[]
): ScopeRegistry => {
  if (!Array.isArray(specs))
    throw new TypeError("defineScopeDimensions: expected a list of dimensions");
  return build(specs, "defineScopeDimensions");
};

/** One registry of several; a key declared in two throws `TypeError`. */
const mergeScopeDimensions = (
  ...registries: readonly ScopeRegistry[]
): ScopeRegistry =>
  build(
    registries.flatMap((registry) => registry.list()),
    "mergeScopeDimensions"
  );

/**
 * A session's scopes from a user's assignments (`SessionUser.scopes`): each dimension with at
 * least one value becomes an entry. Null stays null (users off).
 */
const toScopes = (
  assignments: Readonly<Record<string, readonly string[]>> | null
): Scopes | null =>
  assignments === null
    ? null
    : new Map(
        Object.entries(assignments)
          .filter(([, values]) => values.length > 0)
          .map(([dimension, values]) => [dimension, new Set(values)])
      );

/** Whether the scopes let the user reach the record `valueId` of `dimension`. */
const scopeAllows = (
  scopes: Scopes | null,
  dimension: string,
  valueId: string
): boolean => {
  const allowed = scopes?.get(dimension);
  return allowed === undefined || allowed.has(valueId);
};

/**
 * The ids a list of `dimension` is limited to (for an `IN (…)` filter), or null when the user
 * is not limited in it.
 */
const scopeValues = (
  scopes: Scopes | null,
  dimension: string
): readonly string[] | null => {
  const allowed = scopes?.get(dimension);
  return allowed === undefined ? null : [...allowed];
};

/**
 * A session's scopes from a user's assignments and the dimensions their role limits them in
 * (`SessionUser.limitedDimensions`): a limited dimension without any assigned record maps to an
 * empty set, so the user reaches nothing of it (an instructor without their own record sees no
 * session) instead of everything. Null stays null (users off).
 */
const toSessionScopes = (
  assignments: Readonly<Record<string, readonly string[]>> | null,
  limited: readonly string[] = []
): Scopes | null => {
  const scopes = toScopes(assignments);
  if (scopes === null) return null;
  const all = new Map(scopes);
  for (const dimension of limited)
    if (!all.has(dimension)) all.set(dimension, new Set());
  return all;
};

/**
 * What a record is classified by in each dimension: the id of its branch, its instructor, its
 * treasury account; several ids when it has several (a session with two instructors); null when
 * it has none. A dimension the record is not classified by is left out.
 */
type RecordScope = Readonly<
  Record<string, string | null | undefined | readonly string[]>
>;

/**
 * The first dimension whose limit the record falls outside, or null when the scopes reach it.
 * A dimension the record leaves out is not checked; one it names with no value (null, empty) is
 * outside a limit, so a group without a branch stays hidden from a user limited to branches.
 */
const outOfScope = (
  scopes: Scopes | null,
  record: RecordScope
): string | null => {
  if (scopes === null) return null;
  for (const [dimension, allowed] of scopes) {
    if (!Object.hasOwn(record, dimension)) continue;
    const value = record[dimension];
    const ids =
      value === null || value === undefined
        ? []
        : typeof value === "string"
          ? [value]
          : value;
    if (!ids.some((id) => allowed.has(id))) return dimension;
  }
  return null;
};

/** Whether the scopes reach a record in every dimension it is classified by. */
const recordInScope = (scopes: Scopes | null, record: RecordScope): boolean =>
  outOfScope(scopes, record) === null;

/** A condition for a list query's `WHERE`, with its parameters in order. */
type ScopeFilter = { where: string; params: string[] };

/**
 * The condition that limits a list to the session's scopes, for the columns that hold each
 * dimension's record (`{ branch: "branch_unit_id", instructor: "g.instructor_id" }`): every
 * limited dimension becomes `column IN (…)` (a row whose column is NULL falls out, as in
 * `recordInScope`), an empty limit `0`. Null when no listed dimension is limited. A column name
 * out of form throws `TypeError`, so nothing but a name reaches the SQL.
 */
const scopeFilter = (
  scopes: Scopes | null,
  columns: Readonly<Record<string, string>>
): ScopeFilter | null => {
  const parts: string[] = [];
  const params: string[] = [];
  for (const [dimension, column] of Object.entries(columns)) {
    if (typeof column !== "string" || !COLUMN_PATTERN.test(column))
      throw new TypeError(
        `scopeFilter: the column of ${dimension} is a snake_case name (optionally table.column), received ${JSON.stringify(column)}`
      );
    const allowed = scopes?.get(dimension);
    if (allowed === undefined) continue;
    if (allowed.size === 0) {
      parts.push("0");
      continue;
    }
    parts.push(`${column} IN (${[...allowed].map(() => "?").join(", ")})`);
    params.push(...allowed);
  }
  return parts.length === 0
    ? null
    : { where: parts.map((part) => `(${part})`).join(" AND "), params };
};

export type {
  RecordScope,
  ScopeDimensionSpec,
  ScopeFilter,
  ScopeRegistry,
  Scopes,
};
export {
  ACCESS_UNIT_TYPE,
  defineScopeDimensions,
  mergeScopeDimensions,
  outOfScope,
  recordInScope,
  scopeAllows,
  scopeFilter,
  scopeValues,
  toScopes,
  toSessionScopes,
};
