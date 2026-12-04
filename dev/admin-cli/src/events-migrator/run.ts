import type { Auth } from "firebase-admin/auth";
import { Pool } from "pg";
import type { MigrateConfig } from "./config.js";
import { targetLabel } from "./config.js";
import { resolveAppUser } from "./identity.js";
import { insertEvents, verifyEventIds } from "./migrate.js";
import { loadDumpEvents } from "./sqlite.js";

export type MigrateReport = {
  command: "migrate-events";
  source: string;
  target: string;
  dumpUser: { id: string; email: string };
  firebaseUid: string;
  appUserId: string;
  userCreated: boolean;
  identityLinked: boolean;
  sourceEvents: number;
  inserted: number;
  existing: number;
  verified: number;
  dryRun: boolean;
};

export async function runMigrateEvents({
  config,
  auth,
}: {
  config: MigrateConfig;
  auth: Auth;
}): Promise<MigrateReport> {
  const { dumpUser, events } = await loadDumpEvents({
    path: config.sqlitePath,
    email: config.email,
  });
  const firebaseUser = await auth.getUserByEmail(dumpUser.email);

  if (config.dryRun) {
    return {
      command: "migrate-events",
      source: config.sqlitePath,
      target: "dry-run",
      dumpUser,
      firebaseUid: firebaseUser.uid,
      appUserId: "(lookup on write)",
      userCreated: false,
      identityLinked: false,
      sourceEvents: events.length,
      inserted: 0,
      existing: events.length,
      verified: 0,
      dryRun: true,
    };
  }

  const pool = new Pool({ connectionString: config.postgresUrl });
  const client = await pool.connect();
  try {
    await client.query("begin");
    const resolved = await resolveAppUser({
      client,
      firebaseUid: firebaseUser.uid,
      email: dumpUser.email,
      displayName: firebaseUser.displayName ?? null,
      emailVerified: firebaseUser.emailVerified,
      role: "admin",
    });
    const inserted = await insertEvents({
      client,
      events,
      userId: resolved.user.id,
      batchSize: config.batchSize,
    });
    const verified = await verifyEventIds({
      client,
      eventIds: events.map((event) => event.event_id),
    });
    await client.query("commit");
    if (verified < events.length) {
      throw new Error(
        `Event-log migrate did not verify every source event (${verified}/${events.length})`,
      );
    }
    return {
      command: "migrate-events",
      source: config.sqlitePath,
      target: targetLabel({ url: config.postgresUrl }),
      dumpUser,
      firebaseUid: firebaseUser.uid,
      appUserId: resolved.user.id,
      userCreated: resolved.created,
      identityLinked: resolved.linked,
      sourceEvents: events.length,
      inserted,
      existing: events.length - inserted,
      verified,
      dryRun: false,
    };
  } catch (error: unknown) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}
