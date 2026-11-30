import * as pulumi from "@pulumi/pulumi";
import { beforeAll, describe, expect, it } from "vitest";
import { createProgram } from "../lib/program/index.js";
import { pulumiConfig } from "./fixtures.js";
import { createMocks, resolveOutput, type RecordedResource } from "./mocks.js";

const resources: RecordedResource[] = [];

beforeAll(async () => {
  await pulumi.runtime.setMocks(createMocks({ resources }), "test-project", "emulator", false);
  pulumi.runtime.setAllConfig({
    ...pulumiConfig,
    "gcp:emulatorEndpoint": "http://localhost:4588",
    "gcp:project": "floci-local",
  });
  await pulumi.runtime.runInPulumiStack(async () => {
    const program = await createProgram();
    await resolveOutput({ output: pulumi.all([program.nest.service.uri, program.budget.name]) });
    return {};
  });
});

describe("Floci emulator profile", () => {
  it("points the provider at the emulator", () => {
    const provider = resources.find((resource) => resource.type === "pulumi:providers:gcp");
    expect(provider?.inputs.cloudRunV2CustomEndpoint).toBe("http://localhost:4588/v2/");
    expect(provider?.inputs.pubsubCustomEndpoint).toBe("http://localhost:4588/v1/");
  });

  it("skips services Floci does not expose", () => {
    expect(resources.some((resource) => resource.type.includes("apigateway"))).toBe(false);
    expect(resources.some((resource) => resource.type.includes("artifactregistry"))).toBe(false);
    expect(resources.some((resource) => resource.inputs.name === "ajr-nest")).toBe(true);
    expect(resources.some((resource) => resource.inputs.name === "ajr-event-log-compaction")).toBe(
      true,
    );
    expect(resources.some((resource) => resource.inputs.name === "ajr-budget-alerts")).toBe(true);
  });
});
