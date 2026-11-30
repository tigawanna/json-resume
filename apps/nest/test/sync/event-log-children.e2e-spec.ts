import type { INestApplication } from "@nestjs/common";
import {
  resumeEducationBullet,
  resumeExperience,
  resumeExperienceBullet,
} from "@repo/db/postgres/schema/resume";
import { syncEvent } from "@repo/db/postgres/schema/sync-schema";
import { desc, eq } from "drizzle-orm";
import request from "supertest";
import type { App } from "supertest/types.js";
import type { DrizzleDB } from "../../src/database/database.module.js";
import { createTestApp } from "../support/create-test-app.js";
import { personas } from "../support/personas.js";

describe("Child collection projection (e2e)", () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;
  let closeDatabase: () => Promise<void>;

  beforeAll(async () => {
    const started = await createTestApp();
    app = started.app;
    db = started.db;
    closeDatabase = started.close;
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it("projects child rows, partial updates and deletes through parent ownership", async () => {
    const parentId = "owned-experience";
    const bulletId = "owned-experience-bullet";
    await push(personas.member.id, [
      event({
        collectionId: "resumeExperience",
        key: parentId,
        payload: {
          id: parentId,
          userId: personas.member.id,
          company: "Owned Co",
          role: "Engineer",
        },
      }),
      event({
        collectionId: "resumeExperienceBullet",
        key: bulletId,
        payload: {
          id: bulletId,
          experienceId: parentId,
          text: "Shipped a feature",
        },
      }),
    ]);
    await push(personas.member.id, [
      event({
        type: "update",
        collectionId: "resumeExperienceBullet",
        key: bulletId,
        payload: {
          text: "Shipped two features",
        },
      }),
    ]);

    const [updated] = await db
      .select()
      .from(resumeExperienceBullet)
      .where(eq(resumeExperienceBullet.id, bulletId))
      .limit(1);
    const [updateEvent] = await db
      .select({ error: syncEvent.projectionError })
      .from(syncEvent)
      .where(eq(syncEvent.key, bulletId))
      .orderBy(desc(syncEvent.globalSeq))
      .limit(1);
    expect(updateEvent?.error).toBeNull();
    expect(updated).toMatchObject({ experienceId: parentId, text: "Shipped two features" });

    await push(personas.member.id, [
      event({ type: "delete", collectionId: "resumeExperienceBullet", key: bulletId, payload: {} }),
    ]);
    const [deleted] = await db
      .select()
      .from(resumeExperienceBullet)
      .where(eq(resumeExperienceBullet.id, bulletId))
      .limit(1);
    expect(deleted).toBeUndefined();
  });

  it("retries a child that arrives before its parent in the same push", async () => {
    const parentId = "later-education";
    const bulletId = "later-education-bullet";
    await push(personas.member.id, [
      event({
        collectionId: "resumeEducationBullet",
        key: bulletId,
        payload: {
          id: bulletId,
          educationId: parentId,
          text: "Retried child",
        },
      }),
      event({
        collectionId: "resumeEducation",
        key: parentId,
        payload: {
          id: parentId,
          userId: personas.member.id,
          school: "State University",
          degree: "BSc",
        },
      }),
    ]);

    const [row] = await db
      .select()
      .from(resumeEducationBullet)
      .where(eq(resumeEducationBullet.id, bulletId))
      .limit(1);
    const [childEvent] = await db
      .select({ error: syncEvent.projectionError })
      .from(syncEvent)
      .where(eq(syncEvent.key, bulletId))
      .limit(1);
    expect(childEvent?.error).toBeNull();
    expect(row).toMatchObject({ educationId: parentId, text: "Retried child" });
  });

  it("does not allow a child to reference another user parent", async () => {
    const parentId = "admin-experience";
    const bulletId = "cross-owner-bullet";
    await push(personas.admin.id, [
      event({
        collectionId: "resumeExperience",
        key: parentId,
        payload: {
          id: parentId,
          userId: personas.admin.id,
          company: "Admin Co",
          role: "Admin",
        },
      }),
    ]);
    const [parent] = await db
      .select({ userId: resumeExperience.userId })
      .from(resumeExperience)
      .where(eq(resumeExperience.id, parentId))
      .limit(1);
    expect(parent?.userId).toBe(personas.admin.id);
    await push(personas.member.id, [
      event({
        collectionId: "resumeExperienceBullet",
        key: bulletId,
        payload: {
          id: bulletId,
          experienceId: parentId,
          text: "Forbidden child",
        },
      }),
    ]);

    const [row] = await db
      .select()
      .from(resumeExperienceBullet)
      .where(eq(resumeExperienceBullet.id, bulletId))
      .limit(1);
    const [failedEvent] = await db
      .select({ error: syncEvent.projectionError, userId: syncEvent.userId })
      .from(syncEvent)
      .where(eq(syncEvent.key, bulletId))
      .limit(1);
    expect(failedEvent?.userId).toBe(personas.member.id);
    expect(failedEvent?.error).toContain("owner mismatch");
    expect(row).toBeUndefined();
  });

  function push(userId: string, events: Array<Record<string, unknown>>) {
    return request(app.getHttpServer())
      .post("/api/sync/events")
      .set("x-mock-user", userId)
      .send(events)
      .expect(200);
  }

  function event({
    collectionId,
    key,
    payload,
    type = "insert",
  }: {
    collectionId: string;
    key: string;
    payload: Record<string, unknown>;
    type?: "insert" | "update" | "delete";
  }) {
    return {
      eventId: crypto.randomUUID(),
      collectionId,
      type,
      key,
      payload,
      txId: crypto.randomUUID(),
      clientId: "test-client",
      schemaVersion: 1,
      timestamp: Date.now(),
    };
  }
});
