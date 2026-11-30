import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types.js";
import { createTestApp } from "../support/create-test-app.js";
import { personas } from "../support/personas.js";

describe("auth viewer", () => {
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

  it("returns the provider-neutral identity without session metadata", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/viewer")
      .set("x-mock-user", personas.member.id)
      .expect(200);
    expect(response.body.user).toMatchObject({
      id: personas.member.id,
      email: personas.member.email,
      name: personas.member.name,
      role: "user",
    });
    expect(response.body.session).toBeUndefined();
    expect(typeof response.body.user.createdAt).toBe("string");
    expect(typeof response.body.user.updatedAt).toBe("string");
  });

  it("rejects a request without an identity", async () => {
    await request(app.getHttpServer()).get("/api/viewer").expect(401);
  });
});
