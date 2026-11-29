import { syncEvent } from "@repo/db/postgres/schema/sync-schema";
import { and, eq, gt } from "drizzle-orm";
import { isFullSnapshot } from "./snapshot.js";
import type { EventLogExecutor } from "./types.js";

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
    .select({
      globalSeq: syncEvent.globalSeq,
      collectionId: syncEvent.collectionId,
      key: syncEvent.key,
      type: syncEvent.type,
      payload: syncEvent.payload,
      serverTimestamp: syncEvent.serverTimestamp,
      projectedAt: syncEvent.projectedAt,
      projectionFailedAt: syncEvent.projectionFailedAt,
    })
    .from(syncEvent)
    .where(and(eq(syncEvent.userId, userId), gt(syncEvent.globalSeq, after)))
    .orderBy(syncEvent.globalSeq)
    .limit(limit);
}

export function toSquashable({
  rows,
  requireProjectionDrained,
}: {
  rows: Awaited<ReturnType<typeof loadEventRows>>;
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
