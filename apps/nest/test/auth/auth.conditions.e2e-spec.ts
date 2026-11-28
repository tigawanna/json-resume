import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import type { App } from "supertest/types.js";
import { createTestApp } from "../support/create-test-app.js";
import { personas } from "../support/personas.js";

describe("auth conditions", () => {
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

  it("turns down /me without a usable credential", async () => {
    for (const credential of [undefined, "missing", "   "]) {
      const pending = request(app.getHttpServer()).get("/api/me");
      if (credential) pending.set("x-mock-user", credential);
      await pending.expect(401);
    }
  });

  it("returns the member session without a password", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/me")
      .set("x-mock-user", personas.member.id)
      .expect(200);
    expect(response.body).toMatchObject({
      id: personas.member.id,
      email: personas.member.email,
      role: "user",
    });
    expect(response.body).not.toHaveProperty("password");
  });

  it("turns down a banned member", async () => {
    await request(app.getHttpServer())
      .get("/api/me")
      .set("x-mock-user", personas.banned.id)
      .expect(403);
  });

  it("turns down non-admin personas on the admin probe", async () => {
    for (const persona of [personas.member, personas.noRole, personas.banned]) {
      await request(app.getHttpServer())
        .get("/api/admin/session")
        .set("x-mock-user", persona.id)
        .expect(403);
    }
  });

  it("lets admin and comma-separated admin roles open the admin probe", async () => {
    for (const [persona, expected] of [
      [personas.admin, { role: "admin" }],
      [personas.multiRole, { id: personas.multiRole.id }],
    ] as const) {
      const response = await request(app.getHttpServer())
        .get("/api/admin/session")
        .set("x-mock-user", persona.id)
        .expect(200);
      expect(response.body).toMatchObject(expected);
    }
  });
});
