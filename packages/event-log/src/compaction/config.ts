import type { CompactionOptions, NormalizedCompactionOptions } from "./types.js";

/** Server log retention. Distinct from the 1-day client default in @repo/isomorphic. */
export const DEFAULT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export const MIN_RETENTION_MS = 60 * 60 * 1000;
export const DEFAULT_MAX_USERS = 100;
export const DEFAULT_MAX_EVENTS_PER_USER = 5_000;
/** Soft cap: checked between users, so one in-flight user can overrun it. */
export const DEFAULT_TIME_BUDGET_MS = 120_000;

function bounded({
  value,
  fallback,
  min,
  max,
}: {
  value?: number;
  fallback: number;
  min: number;
  max: number;
}) {
  return Math.min(max, Math.max(min, value ?? fallback));
}

export function normalizeCompactionOptions(
  options: CompactionOptions,
): NormalizedCompactionOptions {
  const retentionMs = bounded({
    value: options.retentionMs,
    fallback: DEFAULT_RETENTION_MS,
    min: MIN_RETENTION_MS,
    max: 365 * 24 * 60 * 60 * 1000,
  });
  return {
    userId: options.userId,
    before: options.force ? Date.now() : Date.now() - retentionMs,
    dryRun: options.dryRun ?? false,
    maxUsers: bounded({ value: options.maxUsers, fallback: DEFAULT_MAX_USERS, min: 1, max: 500 }),
    maxEventsPerUser: bounded({
      value: options.maxEventsPerUser,
      fallback: DEFAULT_MAX_EVENTS_PER_USER,
      min: 100,
      max: 20_000,
    }),
    timeBudgetMs: bounded({
      value: options.timeBudgetMs,
      fallback: DEFAULT_TIME_BUDGET_MS,
      min: 1_000,
      max: 600_000,
    }),
    requireProjectionDrained: options.requireProjectionDrained ?? false,
  };
}
