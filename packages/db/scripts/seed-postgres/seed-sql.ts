import type { PoolClient } from "pg";
import type { TableInfo } from "./tables.ts";
import type { SqliteRow } from "./values.ts";

type Queryable = Pick<PoolClient, "query">;

export const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

export function insertSql(
  table: TableInfo,
  rows: SqliteRow[],
  insertOnly: boolean,
  returning?: string,
): string {
  const present = new Set(Object.keys(rows[0] ?? {}));
  const names = table.columns
    .filter((column) => present.has(column.name))
    .map((column) => column.name);
  const columns = names.map(quote).join(", ");
  const tuples = Array.from(
    { length: rows.length },
    (_, row) => `(${names.map((_, column) => `$${row * names.length + column + 1}`).join(", ")})`,
  ).join(", ");
  const prefix = `insert into "public".${quote(table.name)} (${columns}) values ${tuples}`;
  let statement: string;
  if (insertOnly || table.primaryKeys.length === 0) {
    statement = `${prefix} on conflict do nothing`;
  } else {
    const keys = new Set(table.primaryKeys);
    const updates = table.columns
      .filter((column) => !keys.has(column.name) && present.has(column.name))
      .map((column) => `${quote(column.name)} = excluded.${quote(column.name)}`)
      .join(", ");
    statement = updates
      ? `${prefix} on conflict (${table.primaryKeys.map(quote).join(", ")}) do update set ${updates}`
      : `${prefix} on conflict do nothing`;
  }
  return returning ? `${statement} returning ${quote(returning)}` : statement;
}

export async function assertTargetTables(db: Queryable, names: string[]): Promise<void> {
  const result = await db.query<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = 'public'",
  );
  const present = new Set(result.rows.map((row) => row.table_name));
  const missing = names.filter((name) => !present.has(name));
  if (missing.length > 0)
    throw new Error(
      `Missing Postgres tables: ${missing.join(", ")}. Run db:migrate:postgres first.`,
    );
}

export async function resetSequences(db: Queryable, tables: TableInfo[]): Promise<void> {
  for (const table of tables) {
    for (const key of table.serialKeys) {
      const sequence = await db.query<{ sequence: string | null }>(
        "select pg_get_serial_sequence($1, $2) as sequence",
        [`public.${table.name}`, key],
      );
      const name = sequence.rows[0]?.sequence;
      if (!name) continue;
      const max = `coalesce((select max(${quote(key)}) from "public".${quote(table.name)}), 0)`;
      await db.query(
        `select setval($1, greatest(${max}, (select last_value from ${name})), true)`,
        [name],
      );
    }
  }
}

export async function verify(
  db: Queryable,
  table: TableInfo,
  source: SqliteRow[],
): Promise<number> {
  const key = table.primaryKeys[0];
  if (!key || source.length === 0) return 0;
  const keys = source
    .map((row) => row[key])
    .filter((value) => value !== null && value !== undefined);
  const result = await db.query<{ n: number }>(
    `select count(*)::int as n from "public".${quote(table.name)} where ${quote(key)} = any($1)`,
    [keys],
  );
  return result.rows[0]?.n ?? 0;
}

export async function replayPending(db: Queryable): Promise<void> {
  for (let round = 0; round < 10_000; round += 1) {
    const result = await db.query<{ harvest_pending: { pending: number } }>(
      "select harvest_pending(500) as harvest_pending",
    );
    if ((result.rows[0]?.harvest_pending.pending ?? 0) === 0) return;
  }
  throw new Error("Event replay did not drain after 10,000 batches");
}
