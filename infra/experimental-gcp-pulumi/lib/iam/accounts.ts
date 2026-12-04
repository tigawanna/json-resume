import * as gcp from "@pulumi/gcp";
import type * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import { gcpNames } from "../names.js";

/**
 * One GCP identity per runtime role. Nest and the event-log compactor do not
 * share a service account so a leaked job token cannot call the API as Nest.
 */
export type RuntimeIdentities = {
  /** Cloud Run: Nest HTTP (`apps/nest`). */
  nestApi: gcp.serviceaccount.Account;
  /** Cloud Run Job: weekly `sync_event` squash (same Nest image, job entry). */
  eventLogCompactor: gcp.serviceaccount.Account;
  /** API Gateway backend: the only identity with `run.invoker` on Nest. */
  firebaseApiGateway: gcp.serviceaccount.Account;
  /** Cloud Scheduler: allowed only to start the compactor job. */
  weeklyCompactorScheduler: gcp.serviceaccount.Account;
  /** Cloud Run: budget circuit breaker (`infra/gcp/runtime`). */
  spendGuard: gcp.serviceaccount.Account;
  /** Pub/Sub push OIDC identity into the spend guard. */
  budgetAlertPush: gcp.serviceaccount.Account;
};

export function createRuntimeIdentities({
  config,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}): RuntimeIdentities {
  const options = { provider, parent, dependsOn };
  return {
    nestApi: new gcp.serviceaccount.Account(
      "nest-api-runtime",
      {
        accountId: gcpNames.accounts.nestApi,
        project: config.project,
        displayName: "Nest API (Cloud Run)",
        description:
          "Runs apps/nest on Cloud Run. ADC for Firebase Admin; Secret Manager for Postgres.",
      },
      options,
    ),
    eventLogCompactor: new gcp.serviceaccount.Account(
      "event-log-compactor-runtime",
      {
        accountId: gcpNames.accounts.eventLogCompactor,
        project: config.project,
        displayName: "Event-log compactor (Cloud Run Job)",
        description: "Runs apps/nest/dist/jobs/event-log-compaction against Postgres. No HTTP.",
      },
      options,
    ),
    firebaseApiGateway: new gcp.serviceaccount.Account(
      "firebase-api-gateway-runtime",
      {
        accountId: gcpNames.accounts.firebaseApiGateway,
        project: config.project,
        displayName: "Firebase API Gateway → Nest",
        description: "Google identity token audience for Nest. Not a Firebase user.",
      },
      options,
    ),
    weeklyCompactorScheduler: new gcp.serviceaccount.Account(
      "weekly-compactor-scheduler-runtime",
      {
        accountId: gcpNames.accounts.weeklyCompactorScheduler,
        project: config.project,
        displayName: "Weekly compactor scheduler",
        description: "Cloud Scheduler OAuth identity that POSTs Cloud Run Jobs :run.",
      },
      options,
    ),
    spendGuard: new gcp.serviceaccount.Account(
      "spend-guard-runtime",
      {
        accountId: gcpNames.accounts.spendGuard,
        project: config.project,
        displayName: "Spend guard (budget circuit breaker)",
        description: "Scales Nest to zero and pauses the weekly compactor. Cannot resume.",
      },
      options,
    ),
    budgetAlertPush: new gcp.serviceaccount.Account(
      "budget-alert-push-runtime",
      {
        accountId: gcpNames.accounts.budgetAlertPush,
        project: config.project,
        displayName: "Budget alert Pub/Sub push",
        description: "OIDC identity Pub/Sub uses when pushing billing budget messages.",
      },
      options,
    ),
  };
}
