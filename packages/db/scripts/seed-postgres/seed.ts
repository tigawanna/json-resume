import { Pool } from "pg";
import { targetLabel } from "./config.ts";
import type { SeedConfig } from "./config.ts";
import { openSqlite } from "./sqlite.ts";
import { orderedTables } from "./tables.ts";
import { buildRows } from "./values.ts";
import type { SqliteRow } from "./values.ts";
import {
  assertTargetTables,
  insertSql,
  quote,
  replayPending,
  resetSequences,
  verify,
} from "./seed-sql.ts";

export type TableResult = { name: string; source: number; written: number; verified: number };
export type SeedReport = { target: string; dryRun: boolean; tables: TableResult[] };

export async function seed(config: SeedConfig): Promise<SeedReport> {
  const tables = orderedTables(config.tables, !config.noDeps);
  const sqlite = await openSqlite(config.sqlitePath);
  const pool = config.dryRun ? null : new Pool({ connectionString: config.postgresUrl });
  const client = pool ? await pool.connect() : null;
  const results: TableResult[] = [];

  try {
    const available = new Set(sqlite.tableNames());
    const missing = tables.map((table) => table.name).filter((name) => !available.has(name));
    if (missing.length > 0) throw new Error(`Missing SQLite tables: ${missing.join(", ")}`);
    if (client)
      await assertTargetTables(
        client,
        tables.map((table) => table.name),
      );

    if (client) await client.query("begin");
    try {
      if (client && config.truncate) {
        for (const table of [...tables].reverse())
          await client.query(`delete from "public".${quote(table.name)}`);
      }

      const insertedEventIds: string[] = [];
      for (const table of tables) {
        const source = sqlite.rows(table.name);
        const rows = buildRows(table, source);
        let written = 0;
        if (client && rows.length > 0) {
          const columns = table.columns.filter((column) =>
            Object.hasOwn(rows[0] ?? {}, column.name),
          );
          for (let offset = 0; offset < rows.length; offset += config.batchSize) {
            const batch = rows.slice(offset, offset + config.batchSize);
            const values = batch.flatMap((row) => columns.map((column) => row[column.name]));
            const result = await client.query<{ event_id: string }>(
              insertSql(
                table,
                batch,
                config.insertOnly,
                config.replayEvents && table.name === "sync_event" ? "event_id" : undefined,
              ),
              values,
            );
            written += result.rowCount ?? 0;
            if (config.replayEvents && table.name === "sync_event")
              insertedEventIds.push(...result.rows.map((row) => row.event_id));
          }
        }
        results.push({
          name: table.name,
          source: source.length,
          written,
          verified: client ? await verify(client, table, source) : source.length,
        });
      }

      if (client) {
        if (config.replayEvents && insertedEventIds.length > 0) {
          await client.query(
            `update "public".${quote("sync_event")}
                set projected_at = null, projection_attempts = 0,
                    projection_failed_at = null, projection_error = null
              where event_id = any($1::text[])`,
            [insertedEventIds],
          );
          await replayPending(client);
        }
        await resetSequences(client, tables);
        await client.query("commit");
      }
    } catch (error: unknown) {
      if (client) await client.query("rollback");
      throw error;
    }

    return {
      target: config.dryRun ? "dry-run" : targetLabel(config.postgresUrl),
      dryRun: config.dryRun,
      tables: results,
    };
  } finally {
    client?.release();
    sqlite.close();
    await pool?.end();
  }
}
