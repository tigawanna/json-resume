import * as gcp from "@pulumi/gcp";
import type * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";

export type ServiceAccounts = {
  nest: gcp.serviceaccount.Account;
  compaction: gcp.serviceaccount.Account;
  gateway: gcp.serviceaccount.Account;
  scheduler: gcp.serviceaccount.Account;
  spendGuard: gcp.serviceaccount.Account;
  pubsubPush: gcp.serviceaccount.Account;
};

export function createServiceAccounts({
  config,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}): ServiceAccounts {
  const options = { provider, parent, dependsOn };
  return {
    nest: new gcp.serviceaccount.Account(
      "nest-runtime",
      {
        accountId: "ajr-nest",
        project: config.project,
        description: "Agentic JSON Resume Nest runtime",
      },
      options,
    ),
    compaction: new gcp.serviceaccount.Account(
      "compaction-runtime",
      {
        accountId: "ajr-compaction",
        project: config.project,
        description: "Event-log compaction runtime",
      },
      options,
    ),
    gateway: new gcp.serviceaccount.Account(
      "gateway-runtime",
      {
        accountId: "ajr-gateway",
        project: config.project,
        description: "API Gateway backend identity",
      },
      options,
    ),
    scheduler: new gcp.serviceaccount.Account(
      "scheduler-runtime",
      {
        accountId: "ajr-scheduler",
        project: config.project,
        description: "Cloud Scheduler job invoker",
      },
      options,
    ),
    spendGuard: new gcp.serviceaccount.Account(
      "spend-guard-runtime",
      {
        accountId: "ajr-spend-guard",
        project: config.project,
        description: "Budget-triggered workload shutdown",
      },
      options,
    ),
    pubsubPush: new gcp.serviceaccount.Account(
      "pubsub-push-runtime",
      {
        accountId: "ajr-pubsub-push",
        project: config.project,
        description: "Pub/Sub push OIDC identity",
      },
      options,
    ),
  };
}
