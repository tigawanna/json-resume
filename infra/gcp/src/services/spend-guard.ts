import * as GCP from "@alchemy.run/gcp";
import { adopt } from "alchemy/AdoptPolicy";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import { budgetAlerts } from "./budget-alerts.ts";
import NestApi from "./nest-api.ts";
import {
  BILLING_ACCOUNT_ID,
  BUDGET_CURRENCY,
  BUDGET_PUSH_ACCOUNT_ID,
  GCP_PROJECT_ID,
  SPEND_GUARD_ACCOUNT_ID,
  SPEND_GUARD_AUDIENCE,
  SPEND_GUARD_SERVICE_ID,
  SPEND_GUARD_SUBSCRIPTION_ID,
  SPEND_GUARD_THRESHOLD,
  spendGuardCustomRole,
} from "./spend-guard-names.ts";
import { weeklyCompactor } from "./weekly-compactor.ts";

/**
 * Internal Cloud Run: budget Pub/Sub → scale Nest to 0, pause scheduler,
 * disable API Gateway. No resume. Image from `spend-guard-image.ts`.
 * Do not set `PORT` in spec env (Cloud Run injects it).
 */
export default class SpendGuard extends GCP.Run.Service<SpendGuard>()(
  "SpendGuard",
  Effect.gen(function* () {
    const images = yield* GCP.ArtifactRegistry.Repository("Images", {
      repositoryId: "nest",
      format: "DOCKER",
      description: "Product Nest API images",
    });
    const nest = yield* NestApi;
    const { schedule } = yield* weeklyCompactor;
    const { budgetId } = yield* budgetAlerts;

    const runtime = yield* GCP.IAM.ServiceAccount("SpendGuardRuntime", {
      accountId: SPEND_GUARD_ACCOUNT_ID,
      displayName: "cravfted spend guard",
    }).pipe(adopt(true));

    const push = yield* GCP.IAM.ServiceAccount("BudgetAlertPush", {
      accountId: BUDGET_PUSH_ACCOUNT_ID,
      displayName: "cravfted budget alert Pub/Sub push",
    }).pipe(adopt(true));

    yield* GCP.IAM.Member("SpendGuardCustomRole", {
      kind: "project",
      name: GCP_PROJECT_ID,
      role: spendGuardCustomRole,
      member: Output.interpolate`serviceAccount:${runtime.email}`,
    }).pipe(adopt(true));

    return {
      serviceId: SPEND_GUARD_SERVICE_ID,
      ingress: "INGRESS_TRAFFIC_INTERNAL_ONLY",
      customAudiences: [SPEND_GUARD_AUDIENCE],
      invokerIamDisabled: false,
      template: {
        serviceAccount: runtime.email,
        executionEnvironment: "EXECUTION_ENVIRONMENT_GEN2",
        maxInstanceRequestConcurrency: 4,
        timeout: "120s",
        scaling: { minInstanceCount: 0, maxInstanceCount: 2 },
        containers: [
          {
            name: "spend-guard",
            image: Output.interpolate`${images.registryUri}/spend-guard:latest`,
            ports: [{ containerPort: 8080 }],
            resources: { limits: { cpu: "1", memory: "512Mi" } },
            startupProbe: {
              httpGet: { path: "/healthz", port: 8080 },
              periodSeconds: 5,
              timeoutSeconds: 2,
              failureThreshold: 24,
            },
            env: [
              { name: "NODE_ENV", value: "production" },
              { name: "GCP_PROJECT", value: GCP_PROJECT_ID },
              { name: "NEST_API_SERVICE", value: nest.name },
              { name: "WEEKLY_COMPACTOR_JOB", value: schedule.name },
              { name: "BUDGET_ID", value: budgetId },
              { name: "BILLING_ACCOUNT_ID", value: BILLING_ACCOUNT_ID },
              {
                name: "EXPECTED_SUBSCRIPTION",
                value: `projects/${GCP_PROJECT_ID}/subscriptions/${SPEND_GUARD_SUBSCRIPTION_ID}`,
              },
              { name: "PUSH_SERVICE_ACCOUNT", value: push.email },
              { name: "PUSH_AUDIENCE", value: SPEND_GUARD_AUDIENCE },
              { name: "SPEND_GUARD_THRESHOLD", value: String(SPEND_GUARD_THRESHOLD) },
              { name: "CURRENCY_CODE", value: BUDGET_CURRENCY },
            ],
          },
        ],
      },
    };
  }),
  Effect.succeed({}),
) {}

/** Service, then invoker + push subscription (needs `service.uri`). */
export const spendGuard = Effect.gen(function* () {
  const { topic, budgetId, pubsubTokenCreator } = yield* budgetAlerts;
  const push = yield* GCP.IAM.ServiceAccount("BudgetAlertPush", {
    accountId: BUDGET_PUSH_ACCOUNT_ID,
    displayName: "cravfted budget alert Pub/Sub push",
  }).pipe(adopt(true));

  yield* GCP.IAM.Member("PubSubMintsPushToken", {
    kind: "iam.serviceAccount",
    name: push.name,
    role: "roles/iam.serviceAccountTokenCreator",
    member: pubsubTokenCreator,
  }).pipe(adopt(true));

  const service = yield* SpendGuard;

  yield* GCP.IAM.Member("PushInvokesSpendGuard", {
    kind: "run.service",
    name: service.name,
    role: "roles/run.invoker",
    member: Output.interpolate`serviceAccount:${push.email}`,
  }).pipe(adopt(true));

  const subscription = yield* GCP.PubSub.Subscription("SpendGuardPush", {
    subscriptionId: SPEND_GUARD_SUBSCRIPTION_ID,
    topic: topic.name,
    ackDeadlineSeconds: 120,
    messageRetentionDuration: "604800s",
    retryPolicy: { minimumBackoff: "10s", maximumBackoff: "600s" },
    pushConfig: {
      pushEndpoint: service.uri,
      oidcToken: {
        serviceAccountEmail: push.email,
        audience: SPEND_GUARD_AUDIENCE,
      },
    },
  }).pipe(adopt(true));

  return { service, budgetId, subscription };
});
