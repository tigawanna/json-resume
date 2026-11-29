import * as gcp from "@pulumi/gcp";
import * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import type { ServiceAccounts } from "../iam/accounts.js";

export function createCompactionSchedule({
  config,
  accounts,
  job,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  accounts: ServiceAccounts;
  job: gcp.cloudrunv2.Job;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  const invoker = new gcp.cloudrunv2.JobIamBinding(
    "compaction-scheduler-invoker",
    {
      project: config.project,
      location: config.region,
      name: job.name,
      role: "roles/run.invoker",
      members: [accounts.scheduler.member],
    },
    { provider, parent, dependsOn: [job] },
  );

  const schedule = new gcp.cloudscheduler.Job(
    "weekly-compaction",
    {
      project: config.project,
      region: config.region,
      name: "ajr-weekly-compaction",
      description: "Weekly event-log compaction; starts paused and in dry-run mode",
      schedule: config.schedulerSchedule,
      timeZone: "Etc/UTC",
      paused: config.schedulerPaused,
      attemptDeadline: "60s",
      retryConfig: { retryCount: 0 },
      httpTarget: {
        uri: pulumi.interpolate`https://run.googleapis.com/v2/${job.name}:run`,
        httpMethod: "POST",
        body: Buffer.from("{}", "utf8").toString("base64"),
        headers: { "Content-Type": "application/json" },
        oauthToken: {
          serviceAccountEmail: accounts.scheduler.email,
          scope: "https://www.googleapis.com/auth/cloud-platform",
        },
      },
    },
    { provider, parent, dependsOn: [...dependsOn, invoker] },
  );

  return { schedule, invoker };
}
