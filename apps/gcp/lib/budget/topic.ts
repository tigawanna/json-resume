import * as gcp from "@pulumi/gcp";
import * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import type { ServiceAccounts } from "../iam/accounts.js";

export function createBudgetTopic({
  config,
  accounts,
  projectNumber,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  accounts: ServiceAccounts;
  projectNumber: pulumi.Input<string>;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  const topic = new gcp.pubsub.Topic(
    "budget-alerts",
    {
      project: config.project,
      name: "ajr-budget-alerts",
      messageRetentionDuration: "604800s",
      labels: { application: "agentic-json-resume", component: "spend-guard" },
    },
    { provider, parent, dependsOn },
  );

  const billingPublisher = new gcp.pubsub.TopicIAMMember(
    "billing-publisher",
    {
      project: config.project,
      topic: topic.name,
      role: "roles/pubsub.publisher",
      member: pulumi.interpolate`serviceAccount:service-${projectNumber}@gcp-sa-billing.iam.gserviceaccount.com`,
    },
    { provider, parent, dependsOn: [topic] },
  );

  const pushTokenCreator = new gcp.serviceaccount.IAMBinding(
    "pubsub-push-token-creator",
    {
      serviceAccountId: accounts.pubsubPush.name,
      role: "roles/iam.serviceAccountTokenCreator",
      members: [
        pulumi.interpolate`serviceAccount:service-${projectNumber}@gcp-sa-pubsub.iam.gserviceaccount.com`,
      ],
    },
    { provider, parent, dependsOn: [topic] },
  );

  return { topic, billingPublisher, pushTokenCreator };
}
