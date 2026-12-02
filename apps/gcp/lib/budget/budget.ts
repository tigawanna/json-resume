import * as gcp from "@pulumi/gcp";
import * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";

/**
 * Project-scoped monthly budget. Alerts only — not a hard GCP cap.
 * `spendGuardThreshold` is a fraction (1 = 100% of `budgetAmount`).
 */
export function createMonthlyProjectBudget({
  config,
  topicName,
  projectNumber,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  topicName: pulumi.Input<string>;
  projectNumber: pulumi.Input<string>;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  const units = Math.floor(config.budgetAmount);
  const nanos = Math.round((config.budgetAmount - units) * 1_000_000_000);

  return new gcp.billing.Budget(
    "monthly-project-budget",
    {
      billingAccount: config.budgetBillingAccount,
      displayName: "CraVfted monthly project budget",
      amount: {
        specifiedAmount: { currencyCode: config.budgetCurrency, units: String(units), nanos },
      },
      budgetFilter: {
        calendarPeriod: "MONTH",
        projects: [pulumi.interpolate`projects/${projectNumber}`],
      },
      allUpdatesRule: {
        pubsubTopic: topicName,
        schemaVersion: "1.0",
        disableDefaultIamRecipients: false,
        enableProjectLevelRecipients: true,
      },
      thresholdRules: [
        {
          thresholdPercent: config.spendGuardThreshold * 100,
          spendBasis: "CURRENT_SPEND",
        },
      ],
    },
    { provider, parent, dependsOn },
  );
}
