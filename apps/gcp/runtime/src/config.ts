export type SpendGuardConfig = {
  port: number;
  project: string;
  nestService: string;
  schedulerJob: string;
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
    nestService: required({ env, key: "NEST_SERVICE" }),
    schedulerJob: required({ env, key: "SCHEDULER_JOB" }),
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
