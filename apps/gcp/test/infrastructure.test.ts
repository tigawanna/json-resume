import * as pulumi from "@pulumi/pulumi";
import { beforeAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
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
        program.spendGuard.service.uri,
        program.spendGuardSubscription.pushConfig,
        program.monthlyBudget.name,
      ]),
    });
    return {};
  });
});

describe("GCP Pulumi program", () => {
  it("keeps Nest IAM-private and does not deploy the frontend", async () => {
    const current = requireProgram();
    expect(await resolveOutput({ output: current.nestApi.service.ingress })).toBe(
      "INGRESS_TRAFFIC_ALL",
    );
    expect(await resolveOutput({ output: current.nestApi.service.customAudiences })).toEqual([
      "https://cravfted-nest",
    ]);
    expect(await resolveOutput({ output: current.nestApi.service.location })).toBe("europe-west3");
    expect(await resolveOutput({ output: requireGateway().gateway.region })).toBe("europe-west1");
    expect(await resolveOutput({ output: current.nestApi.service.template })).toMatchObject({
      scaling: { minInstanceCount: 0, maxInstanceCount: 2 },
      maxInstanceRequestConcurrency: 20,
      containers: [
        {
          ports: { containerPort: 8080 },
          startupProbe: { httpGet: { path: "/ready" } },
          livenessProbe: { httpGet: { path: "/ready" } },
        },
      ],
    });
    const gatewayEmail = await resolveOutput({
      output: current.identities.firebaseApiGateway.email,
    });
    const nestMembers = await resolveOutput({ output: current.nestApi.gatewayInvoker.members });
    expect(nestMembers).toEqual([`serviceAccount:${gatewayEmail}`]);
    expect(nestMembers).not.toContain("allUsers");
    expect(resources.some((resource) => resource.inputs.name === "cravfted-web")).toBe(false);
    expect(resources.some((resource) => resource.inputs.accountId === "cravfted-web")).toBe(false);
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
    const gatewayEmail = await resolveOutput({
      output: current.identities.firebaseApiGateway.email,
    });
    expect(await resolveOutput({ output: gateway.apiConfig.gatewayConfig })).toMatchObject({
      backendConfig: { googleServiceAccount: gatewayEmail },
    });
  });

  it("runs one dry-run compaction task and starts its weekly scheduler paused", async () => {
    const current = requireProgram();
    expect(await resolveOutput({ output: current.eventLogCompactor.template })).toMatchObject({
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
              { name: "COMPACTION_MAX_USERS", value: "100" },
            ]),
          }),
        ],
      },
    });
    expect(await resolveOutput({ output: current.weeklyCompactor.schedule.paused })).toBe(true);
    expect(
      await resolveOutput({ output: current.weeklyCompactor.schedule.retryConfig }),
    ).toMatchObject({
      retryCount: 0,
    });
    expect(
      await resolveOutput({ output: current.weeklyCompactor.schedule.httpTarget }),
    ).toMatchObject({
      httpMethod: "POST",
      oauthToken: { scope: "https://www.googleapis.com/auth/cloud-platform" },
    });
  });

  it("wires budget notifications to an authenticated, least-privilege guard", async () => {
    const current = requireProgram();
    expect(await resolveOutput({ output: current.monthlyBudget.budgetFilter })).toMatchObject({
      calendarPeriod: "MONTH",
      projects: ["projects/123456789"],
    });
    expect(await resolveOutput({ output: current.monthlyBudget.allUpdatesRule })).toMatchObject({
      pubsubTopic: "projects/test-project/topics/cravfted-budget-alerts",
      schemaVersion: "1.0",
      disableDefaultIamRecipients: true,
      enableProjectLevelRecipients: false,
    });
    expect(await resolveOutput({ output: current.monthlyBudget.thresholdRules })).toEqual([
      { thresholdPercent: 100, spendBasis: "CURRENT_SPEND" },
    ]);
    expect(await resolveOutput({ output: current.spendGuard.service.customAudiences })).toEqual([
      "https://cravfted-spend-guard",
    ]);
    expect(await resolveOutput({ output: current.spendGuard.service.ingress })).toBe(
      "INGRESS_TRAFFIC_INTERNAL_ONLY",
    );
    expect(
      await resolveOutput({ output: current.spendGuardSubscription.pushConfig }),
    ).toMatchObject({
      pushEndpoint: "https://cravfted-spend-guard-mock.run.app",
      oidcToken: {
        serviceAccountEmail: "cravfted-budget-push@test-project.iam.gserviceaccount.com",
        audience: "https://cravfted-spend-guard",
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
        "serviceusage.services.disable",
      ]),
    );
    expect(role?.inputs.permissions).not.toContain("cloudscheduler.jobs.enable");
    expect(role?.inputs.permissions).not.toContain("serviceusage.services.enable");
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
        "serviceAccount:cravfted-nest@test-project.iam.gserviceaccount.com",
        "serviceAccount:cravfted-compactor@test-project.iam.gserviceaccount.com",
      ]),
    );
  });
});

function requireProgram() {
  if (!program) throw new Error("Pulumi program was not initialized");
  return program;
}

function requireGateway() {
  const gateway = requireProgram().firebaseApiGateway;
  if (!gateway) throw new Error("Gateway was not initialized");
  return gateway;
}
