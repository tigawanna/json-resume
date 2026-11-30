import type { INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import request from "supertest";
import type { App } from "supertest/types.js";
import type { AppEnv } from "../../src/config/env.schema.js";
import { createTestApp } from "../support/create-test-app.js";

type Schema = {
  $ref?: string;
  items?: Schema;
};

type Operation = {
  operationId?: string;
  security?: unknown;
  tags?: string[];
  responses: Record<string, { content?: { "application/json"?: { schema?: Schema } } }>;
};

type OpenApiDocument = {
  servers: Array<{ url: string }>;
  paths: Record<string, Record<string, Operation>>;
  tags: Array<{ name: string }>;
  components: { securitySchemes: Record<string, { type: string }> };
};

describe("Nest OpenAPI contract", () => {
  let app: INestApplication<App>;
  let closeDatabase: () => Promise<void>;
  let document: OpenApiDocument;
  let paths: Record<string, Record<string, Operation>>;

  beforeAll(async () => {
    const started = await createTestApp();
    app = started.app;
    closeDatabase = started.close;
    const response = await request(app.getHttpServer()).get("/api/docs-json").expect(200);
    document = response.body;
    paths = document.paths;
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it("gives every operation a unique operationId", () => {
    const operations = Object.values(paths).flatMap((methods) => Object.values(methods));
    expect(operations.every((operation) => Boolean(operation.operationId))).toBe(true);
    const ids = operations.map((operation) => operation.operationId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("documents the real sync push, pull, and compaction contract", () => {
    for (const [path, method] of [
      ["/sync/events", "post"],
      ["/sync/events", "get"],
      ["/sync/compact", "post"],
    ] as const) {
      const operation = paths[path][method];
      expect(operation.operationId).toEqual(expect.any(String));
      expect(operation.responses["200"].content?.["application/json"]?.schema).toBeDefined();
    }
    expect(paths["/sync"]).toBeUndefined();
  });

  it("serves the configured API server with bearer auth only", () => {
    const serverUrl = app.get(ConfigService<AppEnv, true>).get("SERVER_URL", { infer: true });
    expect(document.servers).toEqual([{ url: `${serverUrl}/api` }]);
    expect(document.paths["/me"]).toBeDefined();
    expect(document.paths["/auth/sign-in/email"]).toBeUndefined();
    expect(document.components.securitySchemes.bearer).toMatchObject({
      type: "http",
      scheme: "bearer",
    });
    expect(document.components.securitySchemes.cookie).toBeUndefined();
    const tags = document.tags.map((tag) => tag.name);
    expect(tags).not.toContain("Better Auth");
    expect(tags).not.toContain("Default");
  });
});
