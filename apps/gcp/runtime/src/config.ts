export type SpendGuardConfig = {
  port: number;
  project: string;
  /** Cloud Run resource name of the Nest API (`cravfted-nest`). */
  nestApiService: string;
  /** Cloud Scheduler resource name of the weekly event-log compactor. */
  weeklyCompactorJob: string;
  budgetId: string;
  billingAccountId: string;
  expectedSubscription: string;
  pushServiceAccount: string;
  pushAudience: string;
  threshold: number;
  currencyCode: string;
};

export function parseConfig({
  env,
}: {
  env: Record<string, string | undefined>;
}): SpendGuardConfig {
  const threshold = Number(required({ env, key: "SPEND_GUARD_THRESHOLD" }));
  const port = Number(env.PORT ?? "8080");
  if (!Number.isFinite(threshold) || threshold <= 0) {
    throw new Error("SPEND_GUARD_THRESHOLD must be a positive number");
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be a valid TCP port");
  }
  const pushAudience = required({ env, key: "PUSH_AUDIENCE" });
  const audience = new URL(pushAudience);
  if (audience.protocol !== "https:") throw new Error("PUSH_AUDIENCE must use HTTPS");

  return {
    port,
    project: required({ env, key: "GCP_PROJECT" }),
    nestApiService: required({ env, key: "NEST_API_SERVICE" }),
    weeklyCompactorJob: required({ env, key: "WEEKLY_COMPACTOR_JOB" }),
    budgetId: required({ env, key: "BUDGET_ID" }),
    billingAccountId: required({ env, key: "BILLING_ACCOUNT_ID" }),
    expectedSubscription: required({ env, key: "EXPECTED_SUBSCRIPTION" }),
    pushServiceAccount: required({ env, key: "PUSH_SERVICE_ACCOUNT" }),
    pushAudience,
    threshold,
    currencyCode: required({ env, key: "CURRENCY_CODE" }),
  };
}

function required({ env, key }: { env: Record<string, string | undefined>; key: string }) {
  const value = env[key]?.trim();
  if (!value) throw new Error(`Missing ${key}`);
  return value;
}
