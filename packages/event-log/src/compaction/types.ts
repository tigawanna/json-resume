import type { SquashReason } from "@repo/isomorphic/sync/squash-plan";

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
  /** Ignore retention and treat every event as eligible to squash. */
  force?: boolean;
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
