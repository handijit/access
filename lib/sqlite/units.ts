import { ACCESS_UNIT_TYPE } from "@handijitcom/access";
import type { Unit, UnitInput } from "@handijitcom/access";
import { uniqueKey } from "@handijitcom/data";
import { compareTr } from "@handijitcom/tr";

import type { StoreContext, UnitRow } from "./context";
import type { UnitsApi } from "./store-types";

const MAX_NAME = 80;
const STATUSES: ReadonlySet<string> = new Set(["active", "passive"]);

/** The units part of the store, and the check the users part's scopes share. */
type UnitsPart = UnitsApi & {
  /** Whether `dimension` keeps its records here (its value type is `ACCESS_UNIT_TYPE`). */
  isUnitDimension: (dimension: string) => boolean;
  /** Whether `id` is a live unit of `kind`. */
  isLiveUnit: (kind: string, id: string) => boolean;
};

/**
 * The units that are only scopes (a branch, a sales
 * channel): one table for every such dimension, `kind` naming the dimension. A unit another
 * package owns (a warehouse) is that package's record and never written here.
 */
const createUnits = (ctx: StoreContext): UnitsPart => {
  const { stores, texts, dimensions } = ctx;

  const isUnitDimension = (dimension: string): boolean =>
    dimensions.has(dimension) &&
    dimensions.get(dimension).valueType === ACCESS_UNIT_TYPE;

  const liveRow = (id: unknown): UnitRow | undefined =>
    typeof id === "string" ? stores.unit.get(id) : undefined;

  const isLiveUnit = (kind: string, id: string): boolean =>
    liveRow(id)?.kind === kind;

  const userCount = (id: string): number =>
    (
      ctx.get<{ n: number }>(
        "SELECT COUNT(DISTINCT user_id) AS n FROM access_scope_assignment WHERE value_id = ? AND value_type = ? AND deleted_at IS NULL",
        id,
        ACCESS_UNIT_TYPE
      ) as { n: number }
    ).n;

  const toUnit = (row: UnitRow): Unit => ({
    id: row.id,
    version: row.version,
    kind: row.kind,
    name: row.name,
    status: row.status,
    userCount: userCount(row.id),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });

  const list = (kind?: string): Unit[] =>
    (kind === undefined
      ? stores.unit.list()
      : stores.unit.list({ where: "kind = ?", params: [kind] })
    )
      .sort(
        (left, right) =>
          Number(left.status === "passive") -
            Number(right.status === "passive") ||
          compareTr(left.name, right.name)
      )
      .map(toUnit);

  const nameTaken = (
    kind: string,
    key: string,
    except: string | null
  ): UnitRow | undefined =>
    ctx.get<UnitRow>(
      "SELECT * FROM access_unit WHERE kind = ? AND name_key = ? AND deleted_at IS NULL AND id IS NOT ?",
      kind,
      key,
      except
    );

  const save = (input: UnitInput): Unit =>
    ctx.transaction(() => {
      const id = input.id ?? null;
      const existing = id === null ? undefined : liveRow(id);
      if (id !== null && existing === undefined)
        ctx.fail("NOT_FOUND", texts.units.notFound);
      const kind = input.kind;
      if (typeof kind !== "string" || !isUnitDimension(kind))
        ctx.fail("INVALID", texts.units.kind, {
          field: "kind",
          values: { kind: String(kind) },
        });
      if (existing !== undefined && existing.kind !== kind)
        ctx.fail("INVALID", texts.units.kindChange, { field: "kind" });
      const name = typeof input.name === "string" ? input.name.trim() : "";
      if (name === "" || [...name].length > MAX_NAME)
        ctx.fail("INVALID", texts.units.name, { field: "name" });
      const status = input.status ?? "active";
      if (!STATUSES.has(status))
        throw new TypeError("units.save: status is active or passive");
      const nameKey = uniqueKey(name);
      const holder = nameTaken(kind, nameKey, id);
      if (holder !== undefined)
        ctx.fail("INVALID", texts.units.nameTaken, {
          field: "name",
          values: {
            dimension: dimensions.label(kind).toLocaleLowerCase("tr-TR"),
            name: holder.name,
          },
        });
      if (existing === undefined)
        return toUnit(
          stores.unit.insert({ kind, name, name_key: nameKey, status })
        );
      if (!Number.isSafeInteger(input.version))
        throw new TypeError(
          "units.save: version is the unit's version the screen read"
        );
      return toUnit(
        stores.unit.update(existing.id, input.version as number, {
          name,
          name_key: nameKey,
          status,
        })
      );
    });

  const remove = (id: string, version: number): void =>
    ctx.transaction(() => {
      const row = liveRow(id);
      if (row === undefined) return ctx.fail("NOT_FOUND", texts.units.notFound);
      // The users limited to a unit keep the assignment when it goes, so they would reach
      // nothing of that dimension (their scope would narrow without anyone choosing it): they
      // are first moved.
      const count = userCount(row.id);
      if (count > 0)
        ctx.fail("CONFLICT", texts.units.inUse, {
          values: { count },
          reason: "in_use",
        });
      stores.unit.remove(row.id, version);
    });

  return {
    list,
    get: (id: string) => {
      const row = liveRow(id);
      return row === undefined ? undefined : toUnit(row);
    },
    save,
    remove,
    isUnitDimension,
    isLiveUnit,
  };
};

export type { UnitsPart };
export { createUnits };
