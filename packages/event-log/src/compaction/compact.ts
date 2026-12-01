import { syncSquashState } from "@repo/db/postgres/schema/sync-schema";
import { planSquash } from "@repo/isomorphic/sync/squash-plan";
import { eq } from "drizzle-orm";
import type { EventLogDb } from "../database/types.js";
import { candidateUserIds } from "./candidates.js";
import { hasUnanchoredPartial, safeCheckpoint, unanchoredRowKeys } from "./checkpoint.js";
import { normalizeCompactionOptions } from "./config.js";
import { loadEventRows, loadRowEventsBefore, mergeEventRows, toSquashable } from "./events.js";
import { deleteRemoved, recordProgress, tryLocks } from "./persist.js";
import type { CompactionOptions, NormalizedCompactionOptions, SquashResult } from "./types.js";

export async function compactEventLog({
  db,
  ...options
}: CompactionOptions & { db: EventLogDb }): Promise<SquashResult> {
  const config = normalizeCompactionOptions(options);
  const startedAt = Date.now();
  const userIds = await candidateUserIds({
    db,
    userId: config.userId,
    before: config.before,
    limit: config.maxUsers,
  });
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
  config: NormalizedCompactionOptions;
}) {
  return db.transaction(async (tx) => {
    if (!(await tryLocks({ tx, userId }))) return emptyPass();
    const [state] = await tx
      .select({ through: syncSquashState.squashedThroughSeq })
      .from(syncSquashState)
      .where(eq(syncSquashState.userId, userId))
      .limit(1);
    const current = state?.through ?? 0;
    const windowRows = await loadEventRows({
      tx,
      userId,
      after: current,
      limit: config.maxEventsPerUser,
    });
    if (windowRows.length === 0) return emptyPass();
    let rows = windowRows;
    let events = toSquashable({ rows, requireProjectionDrained: config.requireProjectionDrained });
    if (hasUnanchoredPartial(events)) {
      const anchors = await loadRowEventsBefore({
        tx,
        userId,
        rows: unanchoredRowKeys(events),
        limit: config.maxEventsPerUser,
      });
      rows = mergeEventRows([windowRows, anchors]);
      events = toSquashable({ rows, requireProjectionDrained: config.requireProjectionDrained });
    }
    const plan = planSquash(events, { before: config.before });
    const through = safeCheckpoint({ events, before: config.before, current });
    const pass = { scanned: rows.length, removed: plan.remove.length, reasons: plan.reasons };
    if (config.dryRun) return pass;
    await deleteRemoved({ tx, userId, seqs: plan.remove.map((row) => row.globalSeq) });
    await recordProgress({ tx, userId, through, removed: pass.removed });
    return pass;
  });
}

function emptyPass() {
  return { scanned: 0, removed: 0, reasons: { superseded: 0, deleted: 0 } };
}
