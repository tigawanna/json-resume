import * as gcp from "@pulumi/gcp";
import * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import type { RuntimeIdentities } from "../iam/accounts.js";
import { gcpNames } from "../names.js";

/**
 * Sunday 03:00 UTC cron that POSTs Cloud Run Jobs `:run` for the event-log
 * compactor. Starts paused (`gcp:schedulerPaused`) until a dry-run is proven.
 *
 * `attemptDeadline` is only the Scheduler → Jobs API call, not the job's 300s
 * runtime.
 */
export function createWeeklyCompactorSchedule({
  config,
  identities,
  eventLogCompactor,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  identities: RuntimeIdentities;
  eventLogCompactor: gcp.cloudrunv2.Job;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  const jobInvoker = new gcp.cloudrunv2.JobIamBinding(
    "event-log-compactor-scheduler-invoker",
    {
      project: config.project,
      location: config.region,
      name: eventLogCompactor.name,
      role: "roles/run.invoker",
      members: [identities.weeklyCompactorScheduler.member],
    },
    { provider, parent, dependsOn: [eventLogCompactor] },
  );

  const schedule = new gcp.cloudscheduler.Job(
    "weekly-event-log-compactor",
    {
      project: config.project,
      region: config.region,
      name: gcpNames.weeklyCompactor,
      description: "Weekly event-log compaction; starts paused and in dry-run mode",
      schedule: config.schedulerSchedule,
      timeZone: "Etc/UTC",
      paused: config.schedulerPaused,
      attemptDeadline: "60s",
      retryConfig: { retryCount: 0 },
      httpTarget: {
        uri: pulumi.interpolate`https://run.googleapis.com/v2/${eventLogCompactor.name}:run`,
        httpMethod: "POST",
        body: Buffer.from("{}", "utf8").toString("base64"),
        headers: { "Content-Type": "application/json" },
        oauthToken: {
          serviceAccountEmail: identities.weeklyCompactorScheduler.email,
          scope: "https://www.googleapis.com/auth/cloud-platform",
        },
      },
    },
    { provider, parent, dependsOn: [...dependsOn, jobInvoker] },
  );

  return { schedule, jobInvoker };
}
