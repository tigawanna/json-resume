import type { INestApplication } from "@nestjs/common";
import { resume } from "@repo/db/postgres/schema/resume";
import { syncBackend, syncEvent } from "@repo/db/postgres/schema/sync-schema";
import { eq } from "drizzle-orm";
import type { App } from "supertest/types.js";
import type { DrizzleDB } from "../../src/database/database.module.js";
import { EventLogHarvester } from "../../src/sync/event-log-harvester.js";
import { ProjectionChargeService } from "../../src/sync/projection-charge.service.js";
import { ProjectionWorker } from "../../src/sync/projection.worker.js";
import { createTestApp } from "../support/create-test-app.js";
import { personas } from "../support/personas.js";

describe("Event projection ordering (e2e)", () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;
  let closeDatabase: () => Promise<void>;

  beforeAll(async () => {
    const started = await createTestApp();
    app = started.app;
    db = started.db;
    closeDatabase = started.close;
    await app.get(ProjectionWorker).onModuleDestroy();
    await app.get(ProjectionChargeService).onModuleDestroy();
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it("serializes concurrent harvesters so the newest event wins", async () => {
    const resumeId = "ordered-resume";
    await db.insert(resume).values({ id: resumeId, userId: personas.member.id, name: "Base" });
    await insertUpdate({ resumeId, name: "First" });
    await insertUpdate({ resumeId, name: "Second" });

    const harvester = app.get(EventLogHarvester);
    await Promise.all([harvester.run({ limit: 10 }), harvester.run({ limit: 10 })]);

    const [row] = await db
      .select({ name: resume.name })
      .from(resume)
      .where(eq(resume.id, resumeId));
    expect(row?.name).toBe("Second");
  });

  it("advances last_projected_seq only across a contiguous applied prefix", async () => {
    const resumeId = "frontier-resume";
    await db.insert(resume).values({ id: resumeId, userId: personas.member.id, name: "Base" });
    await insertUpdate({ resumeId, name: "Prefix" });
    await insertUpdate({ resumeId, name: "Later" });

    const first = await app.get(EventLogHarvester).run({ limit: 1 });
    expect(first.drained).toBe(false);
    const [backend] = await db.select().from(syncBackend).where(eq(syncBackend.id, 1));
    const [firstEvent] = await db
      .select({ seq: syncEvent.globalSeq })
      .from(syncEvent)
      .where(eq(syncEvent.key, resumeId))
      .orderBy(syncEvent.globalSeq);
    expect(backend?.lastProjectedSeq).toBe(firstEvent?.seq);

    const second = await app.get(EventLogHarvester).run({ limit: 10 });
    expect(second.drained).toBe(true);
  });

  function insertUpdate({ resumeId, name }: { resumeId: string; name: string }) {
    return db.insert(syncEvent).values({
      eventId: crypto.randomUUID(),
      userId: personas.member.id,
      collectionId: "resume",
      type: "update",
      key: resumeId,
      payload: { name },
      txId: crypto.randomUUID(),
      clientId: "test-client",
      clientTimestamp: Date.now(),
    });
  }
});
