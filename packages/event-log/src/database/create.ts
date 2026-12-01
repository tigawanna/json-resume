import { schema } from "@repo/db/postgres";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { EventLogDb } from "./types.js";

export function createEventLogDatabase({ url, poolMax }: { url: string; poolMax: number }) {
  const pool = new Pool({
    connectionString: url,
    max: poolMax,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    application_name: "agentic-json-resume-event-log",
  });
  const db: EventLogDb = drizzle({ client: pool, schema });
  return { db, pool };
}
