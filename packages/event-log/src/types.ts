import type { schema } from "@repo/db/postgres";
import type { SquashReason } from "@repo/isomorphic/sync/squash-plan";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

export type EventLogDb = NodePgDatabase<typeof schema>;
export type EventLogExecutor = Pick<EventLogDb, "select" | "insert" | "delete" | "execute">;

export type SquashResult = {
  users: number;
  scanned: number;
  removed: number;
  reasons: Record<SquashReason, number>;
  before: number;
};

export type CompactionOptions = {
  userId?: string;
  retentionMs?: number;
  dryRun?: boolean;
  maxUsers?: number;
  maxEventsPerUser?: number;
  /** Soft cap checked between users; one transaction can still overrun it. */
  timeBudgetMs?: number;
  /** Transitional mode: retain events until the SQL projection has applied them. */
  requireProjectionDrained?: boolean;
};

export type NormalizedCompactionOptions = {
  userId?: string;
  before: number;
  dryRun: boolean;
  maxUsers: number;
  maxEventsPerUser: number;
  timeBudgetMs: number;
  requireProjectionDrained: boolean;
};
