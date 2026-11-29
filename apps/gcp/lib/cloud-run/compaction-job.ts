import * as gcp from "@pulumi/gcp";
import type * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import type { ServiceAccounts } from "../iam/accounts.js";
import { compactionEnvironment } from "./environment.js";

export function createCompactionJob({
  config,
  accounts,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  accounts: ServiceAccounts;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  return new gcp.cloudrunv2.Job(
    "event-log-compaction",
    {
      project: config.project,
      location: config.region,
      name: "ajr-event-log-compaction",
      labels: { application: "agentic-json-resume", component: "compaction", managedBy: "pulumi" },
      template: {
        taskCount: 1,
        parallelism: 1,
        template: {
          serviceAccount: accounts.compaction.email,
          executionEnvironment: "EXECUTION_ENVIRONMENT_GEN2",
          maxRetries: 0,
          timeout: `${config.compactionTimeoutSeconds}s`,
          containers: [
            {
              name: "compaction",
              image: config.nestImage,
              commands: ["node"],
              args: ["apps/nest/dist/jobs/event-log-compaction/main.js"],
              envs: compactionEnvironment({ config }),
              resources: { limits: { cpu: "1", memory: "512Mi" } },
            },
          ],
        },
      },
    },
    { provider, parent, dependsOn },
  );
}
