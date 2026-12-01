export { compactEventLog } from "./compaction/compact.js";
export {
  DEFAULT_MAX_EVENTS_PER_USER,
  DEFAULT_MAX_USERS,
  DEFAULT_RETENTION_MS,
  DEFAULT_TIME_BUDGET_MS,
} from "./compaction/config.js";
export type { CompactionOptions, SquashResult } from "./compaction/types.js";
export { createEventLogDatabase } from "./database/create.js";
export type { EventLogDb } from "./database/types.js";
