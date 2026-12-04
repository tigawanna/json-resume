import type { PoolClient } from "pg";
import type { DumpEvent } from "./sqlite.js";

const COLUMNS = [
  "event_id",
  "user_id",
  "collection_id",
  "type",
  "key",
  "payload",
  "previous",
  "tx_id",
  "client_id",
  "schema_version",
  "client_timestamp",
  "server_timestamp",
] as const;

function asMillis({ value }: { value: unknown }): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`Invalid timestamp: ${String(value)}`);
  return parsed;
}

function parsePayload({ raw }: { raw: unknown }): unknown {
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

function rowValues({ event, userId }: { event: DumpEvent; userId: string }): unknown[] {
  return [
    event.event_id,
    userId,
    event.collection_id,
    event.type,
    event.key,
    parsePayload({ raw: event.payload }),
    event.previous,
    event.tx_id,
    event.client_id,
    event.schema_version,
    asMillis({ value: event.client_timestamp }),
    new Date(asMillis({ value: event.server_timestamp })),
  ];
}

function insertSql({ batchSize }: { batchSize: number }): string {
  const columns = COLUMNS.map((name) => `"${name}"`).join(", ");
  const tuples = Array.from({ length: batchSize }, (_, row) => {
    const slots = COLUMNS.map((_, column) => `$${row * COLUMNS.length + column + 1}`).join(", ");
    return `(${slots})`;
  }).join(", ");
  return `insert into "public"."sync_event" (${columns}) values ${tuples} on conflict ("event_id") do nothing`;
}

export async function insertEvents({
  client,
  events,
  userId,
  batchSize,
}: {
  client: PoolClient;
  events: DumpEvent[];
  userId: string;
  batchSize: number;
}): Promise<number> {
  let written = 0;
  for (let offset = 0; offset < events.length; offset += batchSize) {
    const batch = events.slice(offset, offset + batchSize);
    const values = batch.flatMap((event) => rowValues({ event, userId }));
    const result = await client.query(insertSql({ batchSize: batch.length }), values);
    written += result.rowCount ?? 0;
  }
  return written;
}

export async function verifyEventIds({
  client,
  eventIds,
}: {
  client: PoolClient;
  eventIds: string[];
}): Promise<number> {
  if (eventIds.length === 0) return 0;
  const result = await client.query<{ n: number }>(
    `select count(*)::int as n from "public"."sync_event" where event_id = any($1::text[])`,
    [eventIds],
  );
  return result.rows[0]?.n ?? 0;
}
