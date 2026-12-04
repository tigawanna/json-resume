import { disableWorkloads } from "@repo/gcp-runtime/google/api.js";
import { API_GATEWAY_CONSUMER_SERVICE } from "@repo/gcp-runtime/google/service-usage.js";
import { describe, expect, it } from "vitest";
import { spendGuardConfig } from "../fixtures.js";
import { createFakeGoogleApi } from "./fakes.js";

describe("shutdown actions", () => {
  it("disables Nest, the weekly compactor, and API Gateway", async () => {
    const fake = createFakeGoogleApi();
    await disableWorkloads({ config: spendGuardConfig, client: fake.client });
    expect(fake.isDisabled()).toBe(true);
    expect(fake.requests).toContainEqual(
      expect.objectContaining({
        method: "PATCH",
        url: `https://run.googleapis.com/v2/${spendGuardConfig.nestApiService}`,
        params: { updateMask: "scaling.manualInstanceCount" },
        data: { scaling: { manualInstanceCount: 0 } },
      }),
    );
    expect(fake.requests).toContainEqual(
      expect.objectContaining({
        method: "POST",
        url: `https://cloudscheduler.googleapis.com/v1/${spendGuardConfig.weeklyCompactorJob}:pause`,
      }),
    );
    expect(fake.requests).toContainEqual(
      expect.objectContaining({
        method: "POST",
        url: `https://serviceusage.googleapis.com/v1/projects/${spendGuardConfig.project}/services/${API_GATEWAY_CONSUMER_SERVICE}:disable`,
        data: { disableDependentServices: false },
      }),
    );
  });

  it("treats already-disabled targets as success without toggling them", async () => {
    const fake = createFakeGoogleApi();
    fake.markDisabled();
    await disableWorkloads({ config: spendGuardConfig, client: fake.client });
    expect(fake.requests.every((request) => request.method === "GET")).toBe(true);
    expect(fake.isDisabled()).toBe(true);
  });

  it("surfaces partial failures so Pub/Sub can redeliver", async () => {
    const fake = createFakeGoogleApi();
    fake.failActions();
    await expect(
      disableWorkloads({ config: spendGuardConfig, client: fake.client }),
    ).rejects.toThrow("Action failed");
  });
});
