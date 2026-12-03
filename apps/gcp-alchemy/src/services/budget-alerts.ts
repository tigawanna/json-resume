import * as GCP from "@alchemy.run/gcp";
import { adopt } from "alchemy/AdoptPolicy";
import * as Effect from "effect/Effect";
import { BUDGET_ALERTS_TOPIC_ID, BUDGET_ID, GCP_PROJECT_NUMBER } from "./spend-guard-names.ts";

/** Google-managed publisher. Project `gcp-sa-billing` SAs are not mintable. */
const billingPublisher = "serviceAccount:billing-budget-alert@system.gserviceaccount.com";
const pubsubTokenCreator = `serviceAccount:service-${GCP_PROJECT_NUMBER}@gcp-sa-pubsub.iam.gserviceaccount.com`;

export const budgetAlerts = Effect.gen(function* () {
  const topic = yield* GCP.PubSub.Topic("BudgetAlerts", {
    topicId: BUDGET_ALERTS_TOPIC_ID,
    messageRetentionDuration: "604800s",
  }).pipe(adopt(true));

  yield* GCP.IAM.Member("BillingPublishesBudgetAlerts", {
    kind: "pubsub.topic",
    name: topic.name,
    role: "roles/pubsub.publisher",
    member: billingPublisher,
  }).pipe(adopt(true));

  return { topic, budgetId: BUDGET_ID, pubsubTokenCreator };
});
