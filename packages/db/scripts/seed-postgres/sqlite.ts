import type { SqliteRow } from "./values.ts";

export type SqliteSource = {
  tableNames: () => string[];
  rows: (table: string) => SqliteRow[];
  close: () => void;
};

function names(rows: unknown[]): string[] {
  return rows.map((row) => String((row as { name: string }).name));
}

/** Prefer the repo's better-sqlite3; fall back to Node's built-in SQLite on newer runtimes. */
export async function openSqlite(path: string): Promise<SqliteSource> {
  try {
    const { default: Database } = await import("better-sqlite3");
    const db = new Database(path, { readonly: true, fileMustExist: true });
    return {
      tableNames: () =>
        names(db.prepare("select name from sqlite_master where type = 'table'").all()),
      rows: (table) => db.prepare(`select * from "${table}"`).all() as SqliteRow[],
      close: () => db.close(),
    };
  } catch {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(path, { readOnly: true });
    return {
      tableNames: () =>
        names(db.prepare("select name from sqlite_master where type = 'table'").all()),
      rows: (table) => db.prepare(`select * from "${table}"`).all() as SqliteRow[],
      close: () => db.close(),
    };
  }
}
