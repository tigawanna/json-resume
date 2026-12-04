import { decodeBudgetNotification } from "@repo/gcp-runtime/budget/message.js";
import { parseConfig } from "@repo/gcp-runtime/config.js";
import { describe, expect, it } from "vitest";
import { budgetEnvelope, spendGuardConfig } from "../fixtures.js";

describe("budget notification decoding", () => {
  it("acts at or above the configured threshold", () => {
    expect(
      decodeBudgetNotification({
        body: budgetEnvelope({ threshold: 1 }),
        config: spendGuardConfig,
      }),
    ).toEqual({ shouldDisable: true });
    expect(
      decodeBudgetNotification({
        body: budgetEnvelope({ threshold: 1.2 }),
        config: spendGuardConfig,
      }),
    ).toEqual({ shouldDisable: true });
  });

  it("acknowledges lower and out-of-order updates without requesting an enable", () => {
    expect(
      decodeBudgetNotification({
        body: budgetEnvelope({ threshold: 0.4 }),
        config: spendGuardConfig,
      }),
    ).toEqual({ shouldDisable: false });
  });

  it("ignores routine updates that have not crossed any threshold", () => {
    expect(
      decodeBudgetNotification({
        body: budgetEnvelope({ threshold: null }),
        config: spendGuardConfig,
      }),
    ).toEqual({ shouldDisable: false });
  });

  it("rejects another subscription, budget, schema, or currency", () => {
    const body = budgetEnvelope();
    expect(() =>
      decodeBudgetNotification({
        body: body.replace(
          spendGuardConfig.expectedSubscription,
          "projects/other/subscriptions/other",
        ),
        config: spendGuardConfig,
      }),
    ).toThrow("subscription");
    expect(() =>
      decodeBudgetNotification({
        body: body.replace(spendGuardConfig.budgetId, "other-budget"),
        config: spendGuardConfig,
      }),
    ).toThrow("budgetId");
    expect(() =>
      decodeBudgetNotification({
        body: body.replace('"schemaVersion":"1.0"', '"schemaVersion":"2.0"'),
        config: spendGuardConfig,
      }),
    ).toThrow("schemaVersion");
    expect(() =>
      decodeBudgetNotification({
        body: budgetEnvelope({ currencyCode: "EUR" }),
        config: spendGuardConfig,
      }),
    ).toThrow("currency");
  });

  it("rejects malformed payloads", () => {
    expect(() =>
      decodeBudgetNotification({ body: "not-json", config: spendGuardConfig }),
    ).toThrow();
  });
});

describe("spend guard configuration", () => {
  it("requires shutdown targets and a positive threshold", () => {
    expect(() => parseConfig({ env: {} })).toThrow("SPEND_GUARD_THRESHOLD");
    expect(() =>
      parseConfig({
        env: { ...environment(), SPEND_GUARD_THRESHOLD: "0" },
      }),
    ).toThrow("positive");
  });
});

function environment(): Record<string, string> {
  return {
    GCP_PROJECT: spendGuardConfig.project,
    NEST_API_SERVICE: spendGuardConfig.nestApiService,
    WEEKLY_COMPACTOR_JOB: spendGuardConfig.weeklyCompactorJob,
    BUDGET_ID: spendGuardConfig.budgetId,
    BILLING_ACCOUNT_ID: spendGuardConfig.billingAccountId,
    EXPECTED_SUBSCRIPTION: spendGuardConfig.expectedSubscription,
    PUSH_SERVICE_ACCOUNT: spendGuardConfig.pushServiceAccount,
    PUSH_AUDIENCE: spendGuardConfig.pushAudience,
    SPEND_GUARD_THRESHOLD: String(spendGuardConfig.threshold),
    CURRENCY_CODE: spendGuardConfig.currencyCode,
  };
}
