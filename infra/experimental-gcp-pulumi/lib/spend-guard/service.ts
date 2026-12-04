import * as gcp from "@pulumi/gcp";
import * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import type { RuntimeIdentities } from "../iam/accounts.js";
import { cravftedLabels, gcpNames } from "../names.js";

export const SPEND_GUARD_AUDIENCE = gcpNames.spendGuardAudience;
export const SPEND_GUARD_SUBSCRIPTION = gcpNames.spendGuardSubscription;

/**
 * Budget circuit breaker (`infra/gcp/runtime`). Internal-only Cloud Run.
 * On a qualifying alert: scale Nest to 0, pause the weekly compactor, disable
 * `apigateway.googleapis.com`. Cannot re-enable. Hosting/Postgres stay up.
 */
export function createSpendGuardService({
  config,
  identities,
  monthlyBudget,
  nestApiService,
  weeklyCompactorSchedule,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  identities: RuntimeIdentities;
  monthlyBudget: gcp.billing.Budget;
  nestApiService: gcp.cloudrunv2.Service;
  weeklyCompactorSchedule: gcp.cloudscheduler.Job;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  const service = new gcp.cloudrunv2.Service(
    "spend-guard",
    {
      project: config.project,
      location: config.region,
      name: gcpNames.spendGuard,
      ingress: "INGRESS_TRAFFIC_INTERNAL_ONLY",
      customAudiences: [SPEND_GUARD_AUDIENCE],
      labels: cravftedLabels({ component: "spend-guard" }),
      template: {
        serviceAccount: identities.spendGuard.email,
        executionEnvironment: "EXECUTION_ENVIRONMENT_GEN2",
        maxInstanceRequestConcurrency: 4,
        timeout: "120s",
        scaling: { minInstanceCount: 0, maxInstanceCount: 2 },
        containers: [
          {
            name: "spend-guard",
            image: config.spendGuardImage,
            ports: { containerPort: 8080 },
            envs: [
              { name: "NODE_ENV", value: "production" },
              { name: "PORT", value: "8080" },
              { name: "GCP_PROJECT", value: config.project },
              { name: "NEST_API_SERVICE", value: nestApiService.name },
              { name: "WEEKLY_COMPACTOR_JOB", value: weeklyCompactorSchedule.name },
              {
                name: "BUDGET_ID",
                value: monthlyBudget.name.apply((name) => name.split("/").at(-1) ?? ""),
              },
              { name: "BILLING_ACCOUNT_ID", value: config.budgetBillingAccount },
              {
                name: "EXPECTED_SUBSCRIPTION",
                value: pulumi.interpolate`projects/${config.project}/subscriptions/${SPEND_GUARD_SUBSCRIPTION}`,
              },
              { name: "PUSH_SERVICE_ACCOUNT", value: identities.budgetAlertPush.email },
              { name: "PUSH_AUDIENCE", value: SPEND_GUARD_AUDIENCE },
              { name: "SPEND_GUARD_THRESHOLD", value: String(config.spendGuardThreshold) },
              { name: "CURRENCY_CODE", value: config.budgetCurrency },
            ],
            resources: { limits: { cpu: "1", memory: "256Mi" } },
            startupProbe: {
              httpGet: { path: "/healthz", port: 8080 },
              periodSeconds: 5,
              timeoutSeconds: 2,
              failureThreshold: 24,
            },
          },
        ],
      },
    },
    { provider, parent, dependsOn },
  );

  const pushInvoker = new gcp.cloudrunv2.ServiceIamBinding(
    "spend-guard-push-invoker",
    {
      project: config.project,
      location: config.region,
      name: service.name,
      role: "roles/run.invoker",
      members: [identities.budgetAlertPush.member],
    },
    { provider, parent, dependsOn: [service] },
  );

  return { service, pushInvoker };
}
