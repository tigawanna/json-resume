import { compactEventLog, createEventLogDatabase } from "@repo/event-log";
import { validateJobEnv } from "./env.js";

const env = validateJobEnv({ source: process.env });
const { db, pool } = createEventLogDatabase({
  url: env.POSTGRES_URL,
  poolMax: env.POSTGRES_POOL_MAX,
});

try {
  const result = await compactEventLog({
    db,
    retentionMs: env.COMPACTION_RETENTION_MS,
    dryRun: env.COMPACTION_DRY_RUN === "true",
    maxUsers: env.COMPACTION_MAX_USERS,
    maxEventsPerUser: env.COMPACTION_MAX_EVENTS_PER_USER,
    timeBudgetMs: env.COMPACTION_TIME_BUDGET_MS,
  });
  console.log(JSON.stringify({ event: "event_log_compaction_completed", ...result }));
} catch (error: unknown) {
  console.error(
    JSON.stringify({
      event: "event_log_compaction_failed",
      message: error instanceof Error ? error.message : String(error),
      cause:
        error instanceof Error && error.cause instanceof Error ? error.cause.message : undefined,
    }),
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
