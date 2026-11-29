/** Per-user budgets (per-IP for anonymous callers) for hosted AI orchestration. */
export const AI_RATE_LIMITS = {
  dashboardAssistant: { limit: 20, ttl: 60_000 },
  resumeTailor: { limit: 10, ttl: 60_000 },
} as const;
