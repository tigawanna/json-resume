import * as gcp from "@pulumi/gcp";
import * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import type { RuntimeIdentities } from "../iam/accounts.js";
import { cravftedLabels, gcpNames } from "../names.js";

/** Pub/Sub topic Cloud Billing publishes to; Pub/Sub then pushes the spend guard. */
export function createBudgetAlertTopic({
  config,
  identities,
  projectNumber,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  identities: RuntimeIdentities;
  projectNumber: pulumi.Input<string>;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  const topic = new gcp.pubsub.Topic(
    "budget-alerts",
    {
      project: config.project,
      name: gcpNames.budgetAlerts,
      messageRetentionDuration: "604800s",
      labels: cravftedLabels({ component: "spend-guard" }),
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
    "budget-alert-push-token-creator",
    {
      serviceAccountId: identities.budgetAlertPush.name,
      role: "roles/iam.serviceAccountTokenCreator",
      members: [
        pulumi.interpolate`serviceAccount:service-${projectNumber}@gcp-sa-pubsub.iam.gserviceaccount.com`,
      ],
    },
    { provider, parent, dependsOn: [topic] },
  );

  return { topic, billingPublisher, pushTokenCreator };
}
