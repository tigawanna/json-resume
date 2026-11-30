import * as pulumi from "@pulumi/pulumi";
import { parse } from "yaml";
import { beforeAll, describe, expect, it } from "vitest";
import { createProgram } from "../lib/program/index.js";
import { pulumiConfig } from "./fixtures.js";
import { createMocks, requireRecord, resolveOutput, type RecordedResource } from "./mocks.js";

type Program = Awaited<ReturnType<typeof createProgram>>;
let program: Program | undefined;
const resources: RecordedResource[] = [];

beforeAll(async () => {
  await pulumi.runtime.setMocks(createMocks({ resources }), "test-project", "test", false);
  pulumi.runtime.setAllConfig(pulumiConfig);
  await pulumi.runtime.runInPulumiStack(async () => {
    program = await createProgram();
    await resolveOutput({
      output: pulumi.all([
        requireGateway().apiConfig.openapiDocuments,
        program.guard.service.uri,
        program.subscription.pushConfig,
        program.budget.name,
      ]),
    });
    return {};
  });
});

describe("GCP Pulumi program", () => {
  it("keeps Nest IAM-private and does not deploy the frontend", async () => {
    const current = requireProgram();
    expect(await resolveOutput({ output: current.nest.service.ingress })).toBe(
      "INGRESS_TRAFFIC_ALL",
    );
    expect(await resolveOutput({ output: current.nest.service.customAudiences })).toEqual([
      "https://ajr-nest",
    ]);
    expect(await resolveOutput({ output: current.nest.service.template })).toMatchObject({
      scaling: { minInstanceCount: 0, maxInstanceCount: 3 },
      maxInstanceRequestConcurrency: 20,
      containers: [
        {
          ports: { containerPort: 8080 },
          startupProbe: { httpGet: { path: "/health" } },
          livenessProbe: { httpGet: { path: "/health" } },
        },
      ],
    });
    const gatewayEmail = await resolveOutput({ output: current.accounts.gateway.email });
    const nestMembers = await resolveOutput({ output: current.nest.invoker.members });
    expect(nestMembers).toEqual([`serviceAccount:${gatewayEmail}`]);
    expect(nestMembers).not.toContain("allUsers");
    expect(resources.some((resource) => resource.inputs.name === "ajr-web")).toBe(false);
    expect(resources.some((resource) => resource.inputs.accountId === "ajr-web")).toBe(false);
  });

  it("publishes an authenticated gateway config with a private backend", async () => {
    const current = requireProgram();
    const gateway = requireGateway();
    const documents = await resolveOutput({ output: gateway.apiConfig.openapiDocuments });
    const contents = documents?.[0]?.document.contents;
    if (typeof contents !== "string") throw new Error("Missing OpenAPI contents");
    const document = requireRecord({
      value: parse(Buffer.from(contents, "base64").toString("utf8")),
      label: "OpenAPI document",
    });
    expect(document.security).toEqual([{ firebase: [] }]);
    const paths = requireRecord({ value: document.paths, label: "paths" });
    expect(paths["/api/me"]).toMatchObject({ get: { security: [{ firebase: [] }] } });
    expect(paths["/api/waitlist"]).toMatchObject({ post: { security: [] } });
    expect(paths["/health"]).toMatchObject({ get: { security: [] }, options: { security: [] } });
    const gatewayEmail = await resolveOutput({ output: current.accounts.gateway.email });
    expect(await resolveOutput({ output: gateway.apiConfig.gatewayConfig })).toMatchObject({
      backendConfig: { googleServiceAccount: gatewayEmail },
    });
  });

  it("runs one dry-run compaction task and starts its weekly scheduler paused", async () => {
    const current = requireProgram();
    expect(await resolveOutput({ output: current.compaction.template })).toMatchObject({
      taskCount: 1,
      parallelism: 1,
      template: {
        maxRetries: 0,
        timeout: "300s",
        containers: [
          expect.objectContaining({
            commands: ["node"],
            args: ["apps/nest/dist/jobs/event-log-compaction/main.js"],
            envs: expect.arrayContaining([
              { name: "POSTGRES_POOL_MAX", value: "1" },
              { name: "COMPACTION_DRY_RUN", value: "true" },
            ]),
          }),
        ],
      },
    });
    expect(await resolveOutput({ output: current.scheduler.schedule.paused })).toBe(true);
    expect(await resolveOutput({ output: current.scheduler.schedule.retryConfig })).toMatchObject({
      retryCount: 0,
    });
    expect(await resolveOutput({ output: current.scheduler.schedule.httpTarget })).toMatchObject({
      httpMethod: "POST",
      oauthToken: { scope: "https://www.googleapis.com/auth/cloud-platform" },
    });
  });

  it("wires budget notifications to an authenticated, least-privilege guard", async () => {
    const current = requireProgram();
    expect(await resolveOutput({ output: current.budget.budgetFilter })).toMatchObject({
      calendarPeriod: "MONTH",
      projects: ["projects/123456789"],
    });
    expect(await resolveOutput({ output: current.budget.allUpdatesRule })).toMatchObject({
      pubsubTopic: "projects/test-project/topics/ajr-budget-alerts",
      schemaVersion: "1.0",
    });
    expect(await resolveOutput({ output: current.budget.thresholdRules })).toEqual([
      { thresholdPercent: 100, spendBasis: "CURRENT_SPEND" },
    ]);
    expect(await resolveOutput({ output: current.guard.service.customAudiences })).toEqual([
      "https://ajr-spend-guard",
    ]);
    expect(await resolveOutput({ output: current.guard.service.ingress })).toBe(
      "INGRESS_TRAFFIC_INTERNAL_ONLY",
    );
    expect(await resolveOutput({ output: current.subscription.pushConfig })).toMatchObject({
      pushEndpoint: "https://ajr-spend-guard-mock.run.app",
      oidcToken: {
        serviceAccountEmail: "ajr-pubsub-push@test-project.iam.gserviceaccount.com",
        audience: "https://ajr-spend-guard",
      },
    });
    const role = resources.find(
      (resource) => resource.type === "gcp:projects/iAMCustomRole:IAMCustomRole",
    );
    expect(role?.inputs.permissions).toEqual(
      expect.arrayContaining([
        "run.services.update",
        "run.operations.get",
        "cloudscheduler.jobs.pause",
      ]),
    );
    expect(role?.inputs.permissions).not.toContain("cloudscheduler.jobs.enable");
  });

  it("grants secret access only to the API and compaction identities", () => {
    const bindings = resources.filter(
      (resource) => resource.type === "gcp:secretmanager/secretIamMember:SecretIamMember",
    );
    expect(bindings).toHaveLength(2);
    expect(
      bindings.every((binding) => binding.inputs.role === "roles/secretmanager.secretAccessor"),
    ).toBe(true);
    expect(bindings.map((binding) => binding.inputs.member)).toEqual(
      expect.arrayContaining([
        "serviceAccount:ajr-nest@test-project.iam.gserviceaccount.com",
        "serviceAccount:ajr-compaction@test-project.iam.gserviceaccount.com",
      ]),
    );
  });
});

function requireProgram() {
  if (!program) throw new Error("Pulumi program was not initialized");
  return program;
}

function requireGateway() {
  const gateway = requireProgram().gateway;
  if (!gateway) throw new Error("Gateway was not initialized");
  return gateway;
}
