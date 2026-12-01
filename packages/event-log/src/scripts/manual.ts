import { schema } from "@repo/db/postgres";
import { user } from "@repo/db/postgres/schema/auth-schema";
import { syncEvent } from "@repo/db/postgres/schema/sync-schema";
import { count, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { compactEventLog } from "../compaction/compact.js";
import { buildSeed } from "./fakes.js";

export function createDrizzle({ url, poolMax }: { url: string; poolMax: number }) {
  const pool = new Pool({
    connectionString: url,
    max: poolMax,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    application_name: "agentic-json-resume-nest",
  });
  const db = drizzle({ client: pool, schema });
  return { db, pool };
}

export type DrizzleDB = ReturnType<typeof createDrizzle>["db"];
export type PgPool = ReturnType<typeof createDrizzle>["pool"];
const { db, pool } = createDrizzle({
  url: process.env.POSTGRES_URL!,
  poolMax: 10,
});

const INSERT_CHUNK = 500;

async function seedDB() {
  const { users, events } = buildSeed(100);
  await db
    .insert(user)
    .values(
      users.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        emailVerified: true,
      })),
    )
    .onConflictDoNothing();
  for (let offset = 0; offset < events.length; offset += INSERT_CHUNK) {
    await db.insert(syncEvent).values(events.slice(offset, offset + INSERT_CHUNK));
  }
  const total = await db.select({ count: count() }).from(syncEvent);
  console.log("seeded rows = ", total);
}

async function checkForBloat() {
  const payloadId = sql<string>`${syncEvent.payload}->>'id'`;
  const updateCountSql = sql<number>`count(*) over (partition by ${syncEvent.payload}->>'id')`;
  const rows = await db
    .select({
      payloadId,
      globalSeq: syncEvent.globalSeq,
      serverTimestamp: syncEvent.serverTimestamp,
      updateCount: updateCountSql.mapWith(Number),
    })
    .from(syncEvent)
    .where(eq(syncEvent.type, "update"))
    .orderBy(desc(updateCountSql), payloadId, syncEvent.globalSeq)
    .limit(5);
  console.log(rows);
}

// simple snippet to test compaction see : /docs/nestjs/event-log-compaction-payload-discovery.md
async function run() {
  await db.delete(syncEvent);
  await seedDB();
  const squash = await compactEventLog({ db, force: true });
  console.log("squash", squash);
  await checkForBloat();
  const total = await db.select({ count: count() }).from(syncEvent);
  console.log("total rows = ", total);
}

run()
  .then(() => console.log("done"))
  .catch((error) => console.error("something went wrong === \n", error))
  .finally(() => {
    void pool.end();
  });
