import { DatabaseSync } from "node:sqlite";

import {
  migrateDataTables,
  migrateModule,
  moduleSchemaVersion,
} from "@handijitcom/data/sqlite";
import { describe, expect, test } from "vitest";

import {
  ACCESS_MODULE,
  ACCESS_SCHEMA_VERSION,
  ACCESS_TABLES,
} from "../../lib/sqlite";

describe("ACCESS_MODULE", () => {
  test("should declare the module an engine's migration chain takes, frozen", () => {
    expect(ACCESS_MODULE.name).toBe("access");
    expect(ACCESS_MODULE.layer).toBe("infrastructure");
    expect(ACCESS_MODULE.after).toEqual([]);
    expect(ACCESS_MODULE.tables).toEqual(Object.values(ACCESS_TABLES));
    expect(ACCESS_MODULE.steps).toHaveLength(ACCESS_SCHEMA_VERSION);
    expect(
      ACCESS_MODULE.tables.every((table) => table.prefix === "access_")
    ).toBe(true);
    for (const part of [
      ACCESS_MODULE,
      ACCESS_MODULE.tables,
      ACCESS_MODULE.after,
    ])
      expect(Object.isFrozen(part)).toBe(true);
  });

  test("should bring a new file to the package's version with its steps", () => {
    const db = new DatabaseSync(":memory:");
    migrateDataTables(db);
    expect(
      migrateModule(db, {
        name: ACCESS_MODULE.name,
        steps: ACCESS_MODULE.steps,
      })
    ).toEqual({ from: 0, to: ACCESS_SCHEMA_VERSION });
    expect(moduleSchemaVersion(db, "access")).toBe(ACCESS_SCHEMA_VERSION);
    db.close();
  });
});
