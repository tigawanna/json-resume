import { isTable } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { schema } from "../../src/postgres/schema/index.ts";

export type TableInfo = {
  name: string;
  columns: PgColumn[];
  primaryKeys: string[];
  serialKeys: string[];
  dependsOn: string[];
};

function describe(table: PgTable): TableInfo {
  const config = getTableConfig(table);
  return {
    name: String(config.name),
    columns: config.columns,
    primaryKeys: config.primaryKeys.length
      ? config.primaryKeys.map((column) => String(column.name))
      : config.columns.filter((column) => column.primary).map((column) => String(column.name)),
    serialKeys: config.columns
      .filter((column) => column.columnType.includes("Serial"))
      .map((column) => String(column.name)),
    dependsOn: config.foreignKeys.map((key) =>
      String(getTableConfig(key.reference().foreignTable).name),
    ),
  };
}

const TARGET_ONLY_TABLES = new Set(["sync_projection_charge"]);

function allTables(): TableInfo[] {
  const tables = Object.values(schema).filter(
    (value) => isTable(value) && !TARGET_ONLY_TABLES.has(getTableConfig(value).name),
  );
  return tables.map((table) => describe(table as unknown as PgTable));
}

/** Selected tables, optionally with their dependencies, in foreign-key-safe order. */
export function orderedTables(selected: string[] | null, includeDependencies = true): TableInfo[] {
  const all = allTables();
  const byName = new Map(all.map((table) => [table.name, table]));
  if (selected?.length) {
    const unknown = selected.filter((name) => !byName.has(name));
    if (unknown.length) throw new Error(`Unknown table(s): ${unknown.join(", ")}`);
  }

  const wanted = new Set<string>();
  const include = (name: string): void => {
    const table = byName.get(name);
    if (!table || wanted.has(name)) return;
    wanted.add(name);
    for (const dependency of table.dependsOn) include(dependency);
  };
  for (const name of selected ?? all.map((table) => table.name)) {
    if (includeDependencies) include(name);
    else wanted.add(name);
  }

  const ordered: TableInfo[] = [];
  const visited = new Set<string>();
  const visit = (name: string): void => {
    const table = byName.get(name);
    if (!table || !wanted.has(name) || visited.has(name)) return;
    visited.add(name);
    for (const dependency of table.dependsOn) visit(dependency);
    ordered.push(table);
  };
  for (const name of wanted) visit(name);
  return ordered;
}
