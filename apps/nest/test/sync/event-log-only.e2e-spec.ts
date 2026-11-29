import type { INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { resume } from "@repo/db/postgres/schema/resume";
import { eq } from "drizzle-orm";
import request from "supertest";
import type { App } from "supertest/types.js";
import type { DrizzleDB } from "../../src/database/database.module.js";
import { createTestApp } from "../support/create-test-app.js";
import { personas } from "../support/personas.js";

describe("event-log-only launch mode", () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;
  let closeDatabase: () => Promise<void>;
  const member = { "x-mock-user": personas.member.id };
  const admin = { "x-mock-user": personas.admin.id };

  beforeAll(async () => {
    const started = await createTestApp({ projectionEnabled: false });
    app = started.app;
    db = started.db;
    closeDatabase = started.close;
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it("stores and pulls events without materializing a resume row", async () => {
    const event = {
      eventId: crypto.randomUUID(),
      collectionId: "resume",
      type: "insert",
      key: "event-only-resume",
      payload: { id: "event-only-resume", userId: personas.member.id, name: "Event only" },
      txId: crypto.randomUUID(),
      clientId: "test-client",
      schemaVersion: 1,
      timestamp: Date.now(),
    };
    const pushed = await request(app.getHttpServer())
      .post("/api/sync/events")
      .set(member)
      .send([event])
      .expect(200);
    expect(pushed.body.projectionPending).toBeUndefined();
    expect(pushed.body.confirmed).toEqual([
      { eventId: event.eventId, globalSeq: expect.any(Number) },
    ]);
    expect(await db.select().from(resume).where(eq(resume.id, event.key))).toEqual([]);

    const pulled = await request(app.getHttpServer())
      .get("/api/sync/events")
      .query({ since: 0 })
      .set(member)
      .expect(200);
    expect(pulled.body.events).toEqual(
      expect.arrayContaining([expect.objectContaining({ eventId: event.eventId, key: event.key })]),
    );
  });

  it("keeps readiness up and rejects projected readers and maintenance", async () => {
    expect(app.get(ConfigService).get("SYNC_PROJECTION_ENABLED")).toBe("false");
    const ready = await request(app.getHttpServer()).get("/ready").set(member);
    expect(ready.body).toEqual({ status: "ok" });
    expect(ready.status).toBe(200);
    await request(app.getHttpServer()).get("/api/legacy-import/resumes").set(member).expect(503);
    await request(app.getHttpServer())
      .post("/api/admin/event-log/projection")
      .set(admin)
      .expect(503);
    await request(app.getHttpServer())
      .patch("/api/admin/tables/resume/rows/event-only-resume")
      .set(admin)
      .send({ values: { name: "Blocked" } })
      .expect(503);
  });
});
