import { schema } from "@repo/db/postgres";
import { postgresMigrationsFolder } from "@repo/db/postgres/migrations";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import type { EventLogDb } from "../database/types.js";

export async function createTestDatabase() {
  const adminUrl = process.env.POSTGRES_URL;
  if (!adminUrl) throw new Error("POSTGRES_URL must point to a Postgres database");
  const databaseName = `event_log_test_${crypto.randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: adminUrl, max: 1 });
  admin.on("error", () => undefined);
  let pool: Pool | undefined;
  try {
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    const url = new URL(adminUrl);
    url.pathname = `/${databaseName}`;
    pool = new Pool({ connectionString: url.toString(), max: 2 });
    pool.on("error", () => undefined);
    const db: EventLogDb = drizzle({ client: pool, schema });
    await migrate(db, { migrationsFolder: postgresMigrationsFolder });
    const activePool = pool;
    return {
      db,
      async close() {
        await activePool.end();
        await admin.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`);
        await admin.end();
      },
    };
  } catch (error: unknown) {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
    await admin.end();
    throw error;
  }
}
