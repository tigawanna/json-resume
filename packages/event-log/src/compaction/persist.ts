import { syncEvent, syncSquashState } from "@repo/db/postgres/schema/sync-schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { EventLogExecutor } from "../database/types.js";

const DELETE_CHUNK = 500;
const GLOBAL_LOCK = sql`hashtext('ajr:event-log')`;

export async function tryLocks({ tx, userId }: { tx: EventLogExecutor; userId: string }) {
  const globalLock = await tx.execute<{ locked: boolean }>(
    sql`select pg_try_advisory_xact_lock_shared(${GLOBAL_LOCK}) as locked`,
  );
  if (globalLock.rows[0]?.locked !== true) return false;
  const userLock = await tx.execute<{ locked: boolean }>(
    sql`select pg_try_advisory_xact_lock(hashtext(${`ajr:user:${userId}`})) as locked`,
  );
  return userLock.rows[0]?.locked === true;
}

export async function deleteRemoved({
  tx,
  userId,
  seqs,
}: {
  tx: EventLogExecutor;
  userId: string;
  seqs: number[];
}) {
  for (let index = 0; index < seqs.length; index += DELETE_CHUNK) {
    await tx
      .delete(syncEvent)
      .where(
        and(
          eq(syncEvent.userId, userId),
          inArray(syncEvent.globalSeq, seqs.slice(index, index + DELETE_CHUNK)),
        ),
      );
  }
}

export async function recordProgress({
  tx,
  userId,
  through,
  removed,
}: {
  tx: EventLogExecutor;
  userId: string;
  through: number;
  removed: number;
}) {
  await tx
    .insert(syncSquashState)
    .values({
      userId,
      squashedThroughSeq: through,
      squashedAt: new Date(),
      removedEvents: removed,
    })
    .onConflictDoUpdate({
      target: syncSquashState.userId,
      set: {
        squashedThroughSeq: sql`greatest(${syncSquashState.squashedThroughSeq}, ${through})`,
        squashedAt: new Date(),
        removedEvents: sql`${syncSquashState.removedEvents} + ${removed}`,
      },
    });
}
