import { syncEvent, syncSquashState } from "@repo/db/postgres/schema/sync-schema";
import { planSquash } from "@repo/isomorphic/sync/squash-plan";
import { eq, inArray, sql } from "drizzle-orm";
import { hasUnanchoredPartial, safeCheckpoint } from "./checkpoint.js";
import { candidateUserIds } from "./candidates.js";
import { normalizeCompactionOptions } from "./config.js";
import { loadEventRows, toSquashable } from "./events.js";
import type { CompactionOptions, EventLogDb, SquashResult } from "./types.js";

const DELETE_CHUNK = 500;
const GLOBAL_LOCK = sql`hashtext('ajr:event-log')`;

export async function compactEventLog({
  db,
  ...options
}: CompactionOptions & { db: EventLogDb }): Promise<SquashResult> {
  const config = normalizeCompactionOptions(options);
  const startedAt = Date.now();
  const userIds = await candidateUserIds({ db, userId: config.userId, limit: config.maxUsers });
  const result: SquashResult = {
    users: userIds.length,
    scanned: 0,
    removed: 0,
    reasons: { superseded: 0, deleted: 0 },
    before: config.before,
  };
  for (const userId of userIds) {
    if (Date.now() - startedAt >= config.timeBudgetMs) break;
    const pass = await compactUser({ db, userId, config });
    result.scanned += pass.scanned;
    result.removed += pass.removed;
    result.reasons.superseded += pass.reasons.superseded;
    result.reasons.deleted += pass.reasons.deleted;
  }
  return result;
}

async function compactUser({
  db,
  userId,
  config,
}: {
  db: EventLogDb;
  userId: string;
  config: ReturnType<typeof normalizeCompactionOptions>;
}) {
  return db.transaction(async (tx) => {
    const globalLock = await tx.execute<{ locked: boolean }>(
      sql`select pg_try_advisory_xact_lock_shared(${GLOBAL_LOCK}) as locked`,
    );
    if (globalLock.rows[0]?.locked !== true) return emptyPass();
    const userLock = await tx.execute<{ locked: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtext(${`ajr:user:${userId}`})) as locked`,
    );
    if (userLock.rows[0]?.locked !== true) return emptyPass();

    const [state] = await tx
      .select({ through: syncSquashState.squashedThroughSeq })
      .from(syncSquashState)
      .where(eq(syncSquashState.userId, userId))
      .limit(1);
    const current = state?.through ?? 0;
    const rows = await loadEventRows({
      tx,
      userId,
      after: current,
      limit: config.maxEventsPerUser,
    });
    if (rows.length === 0) return emptyPass();
    let events = toSquashable({ rows, requireProjectionDrained: config.requireProjectionDrained });
    let plan = planSquash(events, { before: config.before });
    let through = safeCheckpoint({ events, before: config.before, current });

    if (through <= current && hasUnanchoredPartial(events)) {
      const history = await loadEventRows({ tx, userId, after: 0, limit: config.maxEventsPerUser });
      events = toSquashable({
        rows: history,
        requireProjectionDrained: config.requireProjectionDrained,
      });
      plan = planSquash(events, { before: config.before });
      through = safeCheckpoint({ events, before: config.before, current });
    }
    const pass = { scanned: rows.length, removed: plan.remove.length, reasons: plan.reasons };
    if (config.dryRun) return pass;

    const seqs = plan.remove.map((row) => row.globalSeq);
    for (let index = 0; index < seqs.length; index += DELETE_CHUNK)
      await tx
        .delete(syncEvent)
        .where(inArray(syncEvent.globalSeq, seqs.slice(index, index + DELETE_CHUNK)));
    if (through <= current) return pass;
    await tx
      .insert(syncSquashState)
      .values({
        userId,
        squashedThroughSeq: through,
        squashedAt: new Date(),
        removedEvents: pass.removed,
      })
      .onConflictDoUpdate({
        target: syncSquashState.userId,
        set: {
          squashedThroughSeq: through,
          squashedAt: new Date(),
          removedEvents: sql`${syncSquashState.removedEvents} + ${pass.removed}`,
        },
      });
    return pass;
  });
}

function emptyPass() {
  return { scanned: 0, removed: 0, reasons: { superseded: 0, deleted: 0 } };
}
