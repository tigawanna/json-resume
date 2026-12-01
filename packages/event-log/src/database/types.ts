import type { schema } from "@repo/db/postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

export type EventLogDb = NodePgDatabase<typeof schema>;
export type EventLogExecutor = Pick<EventLogDb, "select" | "insert" | "delete" | "execute">;
