import type { INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import request from "supertest";
import type { App } from "supertest/types.js";
import type { AppEnv } from "../../src/config/env.schema.js";
import { createTestApp } from "../support/create-test-app.js";
import { personas } from "../support/personas.js";

describe("CSRF protection", () => {
  let app: INestApplication<App>;
  let closeDatabase: () => Promise<void>;
  let frontendOrigin: string;

  beforeAll(async () => {
    const started = await createTestApp();
    app = started.app;
    closeDatabase = started.close;
    frontendOrigin = app.get(ConfigService<AppEnv, true>).get("FRONTEND_URL", { infer: true });
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it("rejects an untrusted Origin on a Nest mutation", async () => {
    await request(app.getHttpServer())
      .post("/api/waitlist")
      .set("x-mock-user", personas.member.id)
      .set("Origin", "https://evil.example")
      .send({ email: "csrf-blocked@example.com", consent: true })
      .expect(403)
      .expect({
        statusCode: 403,
        message: "Cross-site request rejected",
        error: "Forbidden",
      });
  });

  it("rejects cross-site Fetch Metadata without Origin", async () => {
    await request(app.getHttpServer())
      .post("/api/waitlist")
      .set("Sec-Fetch-Site", "cross-site")
      .send({ email: "csrf-metadata@example.com", consent: true })
      .expect(403);
  });

  it("rejects same-site Fetch Metadata without Origin", async () => {
    await request(app.getHttpServer())
      .post("/api/waitlist")
      .set("Sec-Fetch-Site", "same-site")
      .send({ email: "csrf-same-site@example.com", consent: true })
      .expect(403);
  });

  it("allows a trusted browser Origin", async () => {
    await request(app.getHttpServer())
      .post("/api/waitlist")
      .set("Origin", frontendOrigin)
      .set("Sec-Fetch-Site", "same-origin")
      .send({ email: "csrf-browser@example.com", consent: true })
      .expect(200)
      .expect({ joined: true });
  });

  it("preserves non-browser clients with no Origin or Fetch Metadata", async () => {
    await request(app.getHttpServer())
      .post("/api/waitlist")
      .send({ email: "csrf-server-client@example.com", consent: true })
      .expect(200)
      .expect({ joined: true });
  });
});
