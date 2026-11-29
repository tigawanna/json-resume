import * as gcp from "@pulumi/gcp";
import * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import type { ServiceAccounts } from "../iam/accounts.js";
import { SPEND_GUARD_AUDIENCE, SPEND_GUARD_SUBSCRIPTION } from "./service.js";

export function createSpendGuardSubscription({
  config,
  accounts,
  topic,
  guardService,
  guardInvoker,
  pushTokenCreator,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  accounts: ServiceAccounts;
  topic: gcp.pubsub.Topic;
  guardService: gcp.cloudrunv2.Service;
  guardInvoker: gcp.cloudrunv2.ServiceIamBinding;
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
      pushConfig: pulumi.output(guardService.uri).apply((endpoint) => ({
        pushEndpoint: endpoint,
        oidcToken: {
          serviceAccountEmail: accounts.pubsubPush.email,
          audience: SPEND_GUARD_AUDIENCE,
        },
      })),
    },
    { provider, parent, dependsOn: [...dependsOn, guardService, guardInvoker, pushTokenCreator] },
  );
}
