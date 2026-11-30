import type { INestApplication } from "@nestjs/common";
import { syncEvent, syncProjectionCharge } from "@repo/db/postgres/schema/sync-schema";
import { eq } from "drizzle-orm";
import type { App } from "supertest/types.js";
import type { DrizzleDB } from "../../src/database/database.module.js";
import { EventLogHarvester } from "../../src/sync/event-log-harvester.js";
import { ProjectionChargeService } from "../../src/sync/projection-charge.service.js";
import { createTestApp } from "../support/create-test-app.js";
import { personas } from "../support/personas.js";

describe("Projection charge outbox (e2e)", () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;
  let closeDatabase: () => Promise<void>;

  beforeAll(async () => {
    const started = await createTestApp();
    app = started.app;
    db = started.db;
    closeDatabase = started.close;
    await app.get(ProjectionChargeService).onModuleDestroy();
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it("persists charge work before any application-side charging and retries it durably", async () => {
    const eventId = crypto.randomUUID();
    const resumeId = "durable-charge-resume";
    await db.insert(syncEvent).values({
      eventId,
      userId: personas.member.id,
      collectionId: "resume",
      type: "insert",
      key: resumeId,
      payload: { id: resumeId, name: "Durable charge" },
      txId: "durable-charge-tx",
      clientId: "test-client",
      clientTimestamp: Date.now(),
    });

    await app.get(EventLogHarvester).run({ limit: 10 });
    const [pending] = await db
      .select()
      .from(syncProjectionCharge)
      .where(eq(syncProjectionCharge.eventId, eventId))
      .limit(1);
    expect(pending).toMatchObject({ resumeId, userId: personas.member.id });
    expect(pending?.completedAt).toBeNull();

    await app.get(ProjectionChargeService).drain();
    const [completed] = await db
      .select()
      .from(syncProjectionCharge)
      .where(eq(syncProjectionCharge.eventId, eventId))
      .limit(1);
    expect(completed?.completedAt).toBeInstanceOf(Date);
  });
});
