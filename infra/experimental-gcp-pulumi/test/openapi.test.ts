import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { transformOpenApi } from "../lib/api-gateway/openapi.js";
import { gcpConfig } from "./fixtures.js";
import { requireRecord } from "./mocks.js";

const source = `
openapi: 3.0.3
info: { title: Nest, version: 1.0.0 }
servers: [{ url: https://api.example.com/api }]
paths:
  /me:
    get: { responses: { "200": { description: OK } } }
  /waitlist:
    post: { responses: { "200": { description: OK } } }
  /public-resumes/{id}:
    get: { responses: { "200": { description: OK } } }
    patch: { responses: { "200": { description: OK } } }
  /auth/sign-in:
    post: { responses: { "200": { description: OK } } }
  /test-users:
    get: { responses: { "200": { description: OK } } }
`;

describe("API Gateway OpenAPI transform", () => {
  it("normalizes Nest paths and applies explicit method-level policy", () => {
    const document = readDocument({ source });
    const paths = requireRecord({ value: document.paths, label: "paths" });
    expect(paths["/api/me"]).toMatchObject({
      get: { security: [{ firebase: [] }] },
    });
    expect(paths["/api/waitlist"]).toMatchObject({ post: { security: [] } });
    expect(paths["/api/public-resumes/{id}"]).toMatchObject({
      get: { security: [] },
      patch: { security: [{ firebase: [] }] },
    });
    expect(paths["/api/auth/sign-in"]).toBeUndefined();
    expect(paths["/api/test-users"]).toBeUndefined();
    expect(paths["/api/ai/dashboard-assistant"]).toMatchObject({
      post: { security: [{ firebase: [] }] },
    });
    expect(paths["/api/ai/event-sourced-resume-tailor"]).toMatchObject({
      post: { security: [{ firebase: [] }] },
    });
    const publicResume = requireRecord({
      value: paths["/api/public-resumes/{id}"],
      label: "public resume path",
    });
    const publicResumeGet = requireRecord({
      value: publicResume.get,
      label: "public resume get",
    });
    expect(publicResumeGet.parameters).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "id", in: "path", required: true })]),
    );
    expect(paths["/health"]).toMatchObject({ get: { security: [] } });
    expect(paths["/api/me"]).toMatchObject({ options: { security: [] } });
  });

  it("uses Firebase validation and authenticated Cloud Run backend routing", () => {
    const document = readDocument({ source });
    expect(document.security).toEqual([{ firebase: [] }]);
    const components = requireRecord({ value: document.components, label: "components" });
    const schemes = requireRecord({ value: components.securitySchemes, label: "security schemes" });
    expect(schemes.firebase).toMatchObject({
      "x-google-auth": {
        issuer: "https://securetoken.google.com/test-firebase",
        jwksUri:
          "https://www.googleapis.com/service_accounts/v1/metadata/x509/securetoken@system.gserviceaccount.com",
        audiences: ["test-firebase"],
      },
    });
    const management = requireRecord({
      value: document["x-google-api-management"],
      label: "API management",
    });
    const backends = requireRecord({ value: management.backends, label: "backends" });
    expect(backends["nest-api"]).toMatchObject({
      address: "https://cravfted-nest-mock.run.app",
      jwtAudience: "https://cravfted-nest",
      deadline: 300,
    });
  });
});

function readDocument({ source }: { source: string }) {
  const transformed = transformOpenApi({
    source,
    config: gcpConfig,
    backendAddress: "https://cravfted-nest-mock.run.app",
  });
  return requireRecord({ value: parse(transformed), label: "OpenAPI document" });
}
