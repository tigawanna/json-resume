import type { INestApplication } from "@nestjs/common";
import { resume, resumeAiChat } from "@repo/db/postgres/schema/resume";
import { eq } from "drizzle-orm";
import request from "supertest";
import type { App } from "supertest/types.js";
import type { DrizzleDB } from "../../src/database/database.module.js";
import { createTestApp } from "../support/create-test-app.js";
import { personas } from "../support/personas.js";

describe("seeded admin truncation safety", () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;
  let closeDatabase: () => Promise<void>;
  const admin = { "x-mock-user": personas.admin.id };

  beforeAll(async () => {
    const started = await createTestApp();
    app = started.app;
    db = started.db;
    closeDatabase = started.close;
    await db.insert(resume).values({
      id: "resume-truncate-blocked",
      userId: personas.member.id,
      name: "Keep this résumé",
    });
    await db.insert(resumeAiChat).values({
      userId: personas.member.id,
      resumeId: "resume-truncate-blocked",
      messages: "[]",
    });
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it("blocks truncating user rows with dependent data", async () => {
    const preview = await request(app.getHttpServer())
      .get("/api/admin/tables/user/truncate")
      .set(admin)
      .expect(200);
    expect(preview.body.blockedBy).toEqual(
      expect.arrayContaining([expect.objectContaining({ table: "resume_ai_chat", rows: 1 })]),
    );
    await request(app.getHttpServer())
      .post("/api/admin/tables/user/truncate")
      .set(admin)
      .send({ confirm: "user" })
      .expect(400);
  });

  it("blocks résumé truncation referenced by local-only AI chats", async () => {
    const preview = await request(app.getHttpServer())
      .get("/api/admin/tables/resume/truncate")
      .set(admin)
      .expect(200);
    expect(preview.body.blockedBy).toEqual(
      expect.arrayContaining([expect.objectContaining({ table: "resume_ai_chat", rows: 1 })]),
    );
    expect(preview.body.cascades).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ table: "resume_ai_chat" })]),
    );
    await request(app.getHttpServer())
      .post("/api/admin/tables/resume/truncate")
      .set(admin)
      .send({ confirm: "resume" })
      .expect(400);
    expect(await db.select().from(resume).where(eq(resume.id, "resume-truncate-blocked"))).toEqual([
      expect.objectContaining({ id: "resume-truncate-blocked" }),
    ]);
  });
});
