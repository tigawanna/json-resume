import { verifyPushToken } from "@repo/gcp-runtime/google/auth.js";
import { describe, expect, it, vi } from "vitest";
import { spendGuardConfig } from "../fixtures.js";
import { createFakeTokenClient } from "./fakes.js";

describe("Pub/Sub push token verification", () => {
  it("verifies with the configured audience, issuers, and identity", async () => {
    const client = createFakeTokenClient();
    const verify = vi.spyOn(client, "verifySignedJwtWithCertsAsync");
    await verifyPushToken({
      authorization: "Bearer token",
      client,
      audience: spendGuardConfig.pushAudience,
      email: spendGuardConfig.pushServiceAccount,
    });
    expect(verify).toHaveBeenCalledWith(
      "token",
      { key: "certificate" },
      spendGuardConfig.pushAudience,
      ["https://accounts.google.com", "accounts.google.com"],
    );
  });

  it("rejects a different push service account", async () => {
    await expect(
      verifyPushToken({
        authorization: "Bearer token",
        client: createFakeTokenClient({ email: "other@test-project.iam.gserviceaccount.com" }),
        audience: spendGuardConfig.pushAudience,
        email: spendGuardConfig.pushServiceAccount,
      }),
    ).rejects.toThrow("identity");
  });

  it("rejects missing or malformed authorization", async () => {
    const client = createFakeTokenClient();
    await expect(
      verifyPushToken({
        authorization: undefined,
        client,
        audience: spendGuardConfig.pushAudience,
        email: spendGuardConfig.pushServiceAccount,
      }),
    ).rejects.toThrow("bearer");
  });
});
