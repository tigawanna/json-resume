import { describe, expect, it } from "vitest";
import { disableWorkloads } from "../../runtime/src/google/api.js";
import { spendGuardConfig } from "../fixtures.js";
import { createFakeGoogleApi } from "./fakes.js";

describe("shutdown actions", () => {
  it("disables the Nest API and pauses the weekly compactor", async () => {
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
