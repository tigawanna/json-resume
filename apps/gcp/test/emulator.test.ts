import * as pulumi from "@pulumi/pulumi";
import { beforeAll, describe, expect, it } from "vitest";
import { createProgram } from "../lib/program/index.js";
import { pulumiConfig } from "./fixtures.js";
import { createMocks, resolveOutput, type RecordedResource } from "./mocks.js";

const resources: RecordedResource[] = [];
let nestTemplate: unknown;

beforeAll(async () => {
  await pulumi.runtime.setMocks(createMocks({ resources }), "test-project", "emulator", false);
  pulumi.runtime.setAllConfig({
    ...pulumiConfig,
    "gcp:project": "cravfted",
    "cravfted:emulatorEndpoint": "http://localhost:4588",
    "cravfted:firebaseProjectId": "mkulima-mdogo-92c1b",
    "cravfted:firebaseAuthEmulatorHost": "host.docker.internal:19099",
    "cravfted:serverUrl": "http://localhost:4588",
    "cravfted:frontendUrl": "http://localhost:3042",
  });
  await pulumi.runtime.runInPulumiStack(async () => {
    const program = await createProgram();
    nestTemplate = await resolveOutput({ output: program.nestApi.service.template });
    await resolveOutput({
      output: pulumi.all([program.nestApi.service.uri, program.monthlyBudget.name]),
    });
    return {};
  });
});

describe("Floci emulator profile", () => {
  it("uses the fixed Gateway backend audience", () => {
    const nest = resources.find((resource) => resource.inputs.name === "cravfted-nest");
    expect(nest?.inputs.customAudiences).toEqual(["https://cravfted-nest"]);
  });

  it("points the provider at the emulator", () => {
    const provider = resources.find((resource) => resource.type === "pulumi:providers:gcp");
    expect(provider?.inputs.cloudRunV2CustomEndpoint).toBe("http://localhost:4588/v2/");
    expect(provider?.inputs.pubsubCustomEndpoint).toBe("http://localhost:4588/v1/");
  });

  it("uses local HTTP origins and the Firebase Auth emulator", () => {
    expect(nestTemplate).toMatchObject({
      containers: [
        expect.objectContaining({
          envs: expect.arrayContaining([
            { name: "NODE_ENV", value: "development" },
            { name: "FIREBASE_PROJECT_ID", value: "mkulima-mdogo-92c1b" },
            { name: "FIREBASE_AUTH_EMULATOR_HOST", value: "host.docker.internal:19099" },
            { name: "GATEWAY_BACKEND_AUDIENCE", value: "https://cravfted-nest" },
            { name: "FRONTEND_URL", value: "http://localhost:3042" },
          ]),
        }),
      ],
    });
  });

  it("skips services Floci does not expose", () => {
    expect(resources.some((resource) => resource.type === "gcp:projects:Service")).toBe(false);
    expect(resources.some((resource) => resource.type.includes("apigateway"))).toBe(false);
    expect(resources.some((resource) => resource.type.includes("artifactregistry"))).toBe(false);
    expect(resources.some((resource) => resource.inputs.name === "cravfted-nest")).toBe(true);
    expect(
      resources.some((resource) => resource.inputs.name === "cravfted-event-log-compactor"),
    ).toBe(true);
    expect(resources.some((resource) => resource.inputs.name === "cravfted-budget-alerts")).toBe(
      true,
    );
  });
});
