import type { PgColumn } from "drizzle-orm/pg-core";
import type { TableInfo } from "./tables.ts";

export type SqliteRow = Record<string, unknown>;

/** SQLite stores timestamps as epoch ms, JSON as text, booleans as 0/1 and blobs as Buffers. */
export function convertValue(column: PgColumn, raw: unknown): unknown {
  if (raw === undefined || raw === null) return null;

  switch (column.dataType) {
    case "date": {
      const value = typeof raw === "bigint" ? Number(raw) : raw;
      if (value instanceof Date) return value;
      const millis = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(millis)) throw new Error(`Invalid timestamp: ${JSON.stringify(raw)}`);
      return new Date(millis);
    }
    case "json": {
      if (typeof raw === "string") {
        try {
          return JSON.parse(raw);
        } catch {
          return raw;
        }
      }
      if (raw instanceof Uint8Array) return JSON.parse(Buffer.from(raw).toString("utf8"));
      return raw;
    }
    case "boolean":
      return raw === true || raw === 1 || raw === "1" || raw === "true";
    case "custom":
      return raw instanceof Uint8Array ? Buffer.from(raw) : raw;
    default:
      return raw;
  }
}

export function buildRows(table: TableInfo, source: SqliteRow[]): Record<string, unknown>[] {
  return source.map((row, index) => {
    const target: Record<string, unknown> = {};
    for (const column of table.columns) {
      if (!Object.hasOwn(row, column.name)) {
        if (column.hasDefault || !column.notNull) continue;
        throw new Error(`${table.name} row ${index + 1}, missing required column ${column.name}`);
      }
      try {
        target[column.name] = convertValue(column, row[column.name]);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`${table.name} row ${index + 1}, column ${column.name}: ${reason}`);
      }
    }
    return target;
  });
}
