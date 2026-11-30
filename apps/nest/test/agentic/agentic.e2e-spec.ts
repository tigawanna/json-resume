import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types.js";
import { createTestApp } from "../support/create-test-app.js";

describe("external agentic API", () => {
  let app: INestApplication<App>;
  let closeDatabase: () => Promise<void>;

  beforeAll(async () => {
    const started = await createTestApp();
    app = started.app;
    closeDatabase = started.close;
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it("rejects calls without an API key", async () => {
    await request(app.getHttpServer()).post("/api/agentic/resumes/list").send({}).expect(401);
  });

  it("keeps legacy Better Auth API keys disabled", async () => {
    await request(app.getHttpServer())
      .post("/api/agentic/resumes/list")
      .set("x-api-key", "legacy-key")
      .send({ limit: 20, offset: 0 })
      .expect(401);
  });
});
