import { user } from "@repo/db/postgres/schema/auth-schema";
import { syncEvent, syncSquashState } from "@repo/db/postgres/schema/sync-schema";
import { and, asc, eq, gt, lt, sql } from "drizzle-orm";
import type { EventLogDb } from "../database/types.js";

export async function candidateUserIds({
  db,
  userId,
  before,
  limit,
}: {
  db: EventLogDb;
  userId?: string;
  before: number;
  limit: number;
}) {
  if (userId) return [userId];
  const hasExpiredEvents = sql`exists (
    select 1 from ${syncEvent}
    where ${and(
      eq(syncEvent.userId, user.id),
      gt(syncEvent.globalSeq, sql`coalesce(${syncSquashState.squashedThroughSeq}, 0)`),
      lt(syncEvent.serverTimestamp, new Date(before)),
    )}
  )`;
  const rows = await db
    .select({ userId: user.id })
    .from(user)
    .leftJoin(syncSquashState, eq(syncSquashState.userId, user.id))
    .where(hasExpiredEvents)
    .orderBy(sql`${syncSquashState.squashedAt} asc nulls first`, asc(user.id))
    .limit(limit);
  return rows.map((row) => row.userId);
}
