import { syncEvent } from "@repo/db/postgres/schema/sync-schema";
import { and, eq, gt, lt, or } from "drizzle-orm";
import type { EventLogExecutor } from "../database/types.js";
import { isFullSnapshot } from "./snapshot.js";

const eventColumns = {
  globalSeq: syncEvent.globalSeq,
  collectionId: syncEvent.collectionId,
  key: syncEvent.key,
  type: syncEvent.type,
  payload: syncEvent.payload,
  serverTimestamp: syncEvent.serverTimestamp,
  projectedAt: syncEvent.projectedAt,
  projectionFailedAt: syncEvent.projectionFailedAt,
};

export type EventRow = {
  globalSeq: number;
  collectionId: string;
  key: string;
  type: "insert" | "update" | "delete";
  payload: Record<string, unknown>;
  serverTimestamp: Date;
  projectedAt: Date | null;
  projectionFailedAt: Date | null;
};

export async function loadEventRows({
  tx,
  userId,
  after,
  limit,
}: {
  tx: EventLogExecutor;
  userId: string;
  after: number;
  limit: number;
}) {
  return tx
    .select(eventColumns)
    .from(syncEvent)
    .where(and(eq(syncEvent.userId, userId), gt(syncEvent.globalSeq, after)))
    .orderBy(syncEvent.globalSeq)
    .limit(limit);
}

export async function loadRowEventsBefore({
  tx,
  userId,
  rows,
  limit,
}: {
  tx: EventLogExecutor;
  userId: string;
  rows: { collectionId: string; key: string; firstOrder: number }[];
  limit: number;
}) {
  if (rows.length === 0) return [];
  const matches = rows.map((row) =>
    and(
      eq(syncEvent.collectionId, row.collectionId),
      eq(syncEvent.key, row.key),
      lt(syncEvent.globalSeq, row.firstOrder),
    ),
  );
  return tx
    .select(eventColumns)
    .from(syncEvent)
    .where(and(eq(syncEvent.userId, userId), or(...matches)))
    .orderBy(syncEvent.globalSeq)
    .limit(limit);
}

export function mergeEventRows(windows: EventRow[][]) {
  const bySeq = new Map<number, EventRow>();
  for (const window of windows) for (const row of window) bySeq.set(row.globalSeq, row);
  return [...bySeq.values()].sort((left, right) => left.globalSeq - right.globalSeq);
}

export function toSquashable({
  rows,
  requireProjectionDrained,
}: {
  rows: EventRow[];
  requireProjectionDrained: boolean;
}) {
  return rows.map((row) => ({
    ...row,
    order: row.globalSeq,
    at: row.serverTimestamp.getTime(),
    snapshot: isFullSnapshot(row),
    pinned:
      row.collectionId.startsWith("__") ||
      (requireProjectionDrained && (row.projectedAt === null || row.projectionFailedAt !== null)),
  }));
}
