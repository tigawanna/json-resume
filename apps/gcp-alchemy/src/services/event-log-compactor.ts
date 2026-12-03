import * as GCP from "@alchemy.run/gcp";
import { adopt } from "alchemy/AdoptPolicy";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import { grantPostgresAccessor, nestSecrets, postgresUrlEnv } from "./nest-secrets.ts";

/**
 * Weekly `sync_event` squash. Same Nest image as HTTP, different command.
 * No `main`, no Docker/`gcloud`. Own SA so a leaked job token is not Nest.
 * Job env is Postgres + compaction bounds only — not Gateway/Firebase/PORT.
 */
export default class EventLogCompactor extends GCP.Run.Job<EventLogCompactor>()(
  "EventLogCompactor",
  Effect.gen(function* () {
    const images = yield* GCP.ArtifactRegistry.Repository("Images", {
      repositoryId: "nest",
      format: "DOCKER",
      description: "Product Nest API images",
    });

    // Adopt if this accountId already exists (console, gcloud, other tool).
    const runtime = yield* GCP.IAM.ServiceAccount("CompactorRuntime", {
      accountId: "cravfted-compactor",
      displayName: "cravfted event-log Cloud Run Job",
    }).pipe(adopt(true));

    const { postgresUrl } = yield* nestSecrets;

    yield* grantPostgresAccessor({
      id: "CompactorReadsPostgresUrl",
      postgresUrl,
      member: runtime.email,
    });

    return {
      jobId: "cravfted-event-log-compactor",
      taskCount: 1,
      parallelism: 1,
      timeout: "300s",
      maxRetries: 0,
      executionEnvironment: "EXECUTION_ENVIRONMENT_GEN2",
      serviceAccount: runtime.email,
      containers: [
        {
          name: "event-log-compactor",
          image: Output.interpolate`${images.registryUri}/api:latest`,
          command: ["node"],
          args: ["apps/nest/dist/jobs/event-log-compaction/main.js"],
          env: [
            { name: "NODE_ENV", value: "production" },
            { name: "POSTGRES_POOL_MAX", value: "1" },
            { name: "COMPACTION_RETENTION_MS", value: "604800000" },
            { name: "COMPACTION_DRY_RUN", value: "true" },
            { name: "COMPACTION_MAX_USERS", value: "100" },
            { name: "COMPACTION_MAX_EVENTS_PER_USER", value: "5000" },
            { name: "COMPACTION_TIME_BUDGET_MS", value: "120000" },
            postgresUrlEnv({ postgresUrl }),
          ],
          resources: { limits: { cpu: "1", memory: "512Mi" } },
        },
      ],
    };
  }),
  Effect.succeed({}),
) {}
