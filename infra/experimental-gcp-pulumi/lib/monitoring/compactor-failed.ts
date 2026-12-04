import * as gcp from "@pulumi/gcp";
import type * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import { gcpNames } from "../names.js";

/** Email when a weekly event-log compaction execution fails. No-op without an address. */
export function createCompactorFailedAlert({
  config,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  const email = config.compactionAlertEmail;
  if (!email) return undefined;

  const channel = new gcp.monitoring.NotificationChannel(
    "compactor-failed-email",
    {
      project: config.project,
      displayName: "CraVfted compactor failures",
      type: "email",
      labels: { email_address: email },
    },
    { provider, parent, dependsOn },
  );

  const policy = new gcp.monitoring.AlertPolicy(
    "compactor-failed",
    {
      project: config.project,
      displayName: "CraVfted event-log compactor failed",
      combiner: "OR",
      notificationChannels: [channel.id],
      conditions: [
        {
          displayName: "Cloud Run job execution failed",
          conditionThreshold: {
            filter: [
              'resource.type="cloud_run_job"',
              `resource.labels.job_name="${gcpNames.eventLogCompactor}"`,
              'metric.type="run.googleapis.com/job/completed_execution_count"',
              'metric.labels.result="failed"',
            ].join(" AND "),
            comparison: "COMPARISON_GT",
            thresholdValue: 0,
            duration: "0s",
            aggregations: [{ alignmentPeriod: "60s", perSeriesAligner: "ALIGN_DELTA" }],
          },
        },
      ],
    },
    { provider, parent, dependsOn: [...dependsOn, channel] },
  );

  return { channel, policy };
}
