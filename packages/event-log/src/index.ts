export { createEventLogDatabase } from "./database.js";
export { compactEventLog } from "./service.js";
export {
  DEFAULT_MAX_EVENTS_PER_USER,
  DEFAULT_MAX_USERS,
  DEFAULT_RETENTION_MS,
  DEFAULT_TIME_BUDGET_MS,
} from "./config.js";
export type { CompactionOptions, EventLogDb, SquashResult } from "./types.js";
