import { user } from "@repo/db/postgres/schema/auth-schema";
import { syncEvent, syncSquashState } from "@repo/db/postgres/schema/sync-schema";
import { asc, sql } from "drizzle-orm";
import type { EventLogDb } from "./types.js";

export async function candidateUserIds({
  db,
  userId,
  limit,
}: {
  db: EventLogDb;
  userId?: string;
  limit: number;
}) {
  if (userId) return [userId];
  const hasNewEvents = sql`exists (
    select 1 from ${syncEvent}
    where ${syncEvent.userId} = ${user.id}
      and ${syncEvent.globalSeq} > coalesce(${syncSquashState.squashedThroughSeq}, 0)
  )`;
  const rows = await db
    .select({ userId: user.id })
    .from(user)
    .leftJoin(syncSquashState, sql`${syncSquashState.userId} = ${user.id}`)
    .where(hasNewEvents)
    .orderBy(sql`${syncSquashState.squashedAt} asc nulls first`, asc(user.id))
    .limit(limit);
  return rows.map((row) => row.userId);
}
