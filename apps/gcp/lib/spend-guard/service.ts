import * as gcp from "@pulumi/gcp";
import * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import type { ServiceAccounts } from "../iam/accounts.js";

export const SPEND_GUARD_AUDIENCE = "https://ajr-spend-guard";
export const SPEND_GUARD_SUBSCRIPTION = "ajr-budget-spend-guard";

export function createSpendGuardService({
  config,
  accounts,
  budget,
  nestService,
  schedule,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  accounts: ServiceAccounts;
  budget: gcp.billing.Budget;
  nestService: gcp.cloudrunv2.Service;
  schedule: gcp.cloudscheduler.Job;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  const service = new gcp.cloudrunv2.Service(
    "spend-guard",
    {
      project: config.project,
      location: config.region,
      name: "ajr-spend-guard",
      ingress: "INGRESS_TRAFFIC_INTERNAL_ONLY",
      customAudiences: [SPEND_GUARD_AUDIENCE],
      labels: { application: "agentic-json-resume", component: "spend-guard" },
      template: {
        serviceAccount: accounts.spendGuard.email,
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
              { name: "NEST_SERVICE", value: nestService.name },
              { name: "SCHEDULER_JOB", value: schedule.name },
              {
                name: "BUDGET_ID",
                value: budget.name.apply((name) => name.split("/").at(-1) ?? ""),
              },
              { name: "BILLING_ACCOUNT_ID", value: config.budgetBillingAccount },
              {
                name: "EXPECTED_SUBSCRIPTION",
                value: pulumi.interpolate`projects/${config.project}/subscriptions/${SPEND_GUARD_SUBSCRIPTION}`,
              },
              { name: "PUSH_SERVICE_ACCOUNT", value: accounts.pubsubPush.email },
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

  const invoker = new gcp.cloudrunv2.ServiceIamBinding(
    "spend-guard-push-invoker",
    {
      project: config.project,
      location: config.region,
      name: service.name,
      role: "roles/run.invoker",
      members: [accounts.pubsubPush.member],
    },
    { provider, parent, dependsOn: [service] },
  );

  return { service, invoker };
}
