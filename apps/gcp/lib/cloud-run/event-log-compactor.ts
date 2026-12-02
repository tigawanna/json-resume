import * as gcp from "@pulumi/gcp";
import type * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import type { RuntimeIdentities } from "../iam/accounts.js";
import { cravftedLabels, gcpNames } from "../names.js";
import { eventLogCompactorEnvironment } from "./environment.js";

/**
 * Weekly `sync_event` squash: Cloud Run Job `cravfted-event-log-compactor`.
 *
 * Same Nest container image, different entrypoint — it does not boot the HTTP
 * server. See `apps/nest/src/jobs/event-log-compaction/main.ts`. The weekly
 * Cloud Scheduler job in `lib/scheduler/weekly-compactor.ts` is what starts it.
 */
export function createEventLogCompactorJob({
  config,
  identities,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  identities: RuntimeIdentities;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  return new gcp.cloudrunv2.Job(
    "event-log-compactor",
    {
      project: config.project,
      location: config.region,
      name: gcpNames.eventLogCompactor,
      labels: cravftedLabels({ component: "event-log-compactor" }),
      template: {
        taskCount: 1,
        parallelism: 1,
        template: {
          serviceAccount: identities.eventLogCompactor.email,
          executionEnvironment: "EXECUTION_ENVIRONMENT_GEN2",
          maxRetries: 0,
          timeout: `${config.compactionTimeoutSeconds}s`,
          containers: [
            {
              name: "event-log-compactor",
              image: config.nestImage,
              commands: ["node"],
              args: ["apps/nest/dist/jobs/event-log-compaction/main.js"],
              envs: eventLogCompactorEnvironment({ config }),
              resources: { limits: { cpu: "1", memory: "512Mi" } },
            },
          ],
        },
      },
    },
    { provider, parent, dependsOn },
  );
}
