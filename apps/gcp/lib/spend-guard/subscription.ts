import * as gcp from "@pulumi/gcp";
import * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import type { RuntimeIdentities } from "../iam/accounts.js";
import { SPEND_GUARD_AUDIENCE, SPEND_GUARD_SUBSCRIPTION } from "./service.js";

/** Billing budget Pub/Sub → spend-guard Cloud Run (OIDC). At-least-once. */
export function createSpendGuardSubscription({
  config,
  identities,
  topic,
  spendGuardService,
  spendGuardInvoker,
  pushTokenCreator,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  identities: RuntimeIdentities;
  topic: gcp.pubsub.Topic;
  spendGuardService: gcp.cloudrunv2.Service;
  spendGuardInvoker: gcp.cloudrunv2.ServiceIamBinding;
  pushTokenCreator: gcp.serviceaccount.IAMBinding;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  return new gcp.pubsub.Subscription(
    "spend-guard-push",
    {
      project: config.project,
      name: SPEND_GUARD_SUBSCRIPTION,
      topic: topic.name,
      ackDeadlineSeconds: 120,
      messageRetentionDuration: "604800s",
      retryPolicy: { minimumBackoff: "10s", maximumBackoff: "600s" },
      pushConfig: pulumi.output(spendGuardService.uri).apply((endpoint) => ({
        pushEndpoint: endpoint,
        oidcToken: {
          serviceAccountEmail: identities.budgetAlertPush.email,
          audience: SPEND_GUARD_AUDIENCE,
        },
      })),
    },
    {
      provider,
      parent,
      dependsOn: [...dependsOn, spendGuardService, spendGuardInvoker, pushTokenCreator],
    },
  );
}
