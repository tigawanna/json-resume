import * as GCP from "@alchemy.run/gcp";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import { grantPostgresAccessor, nestSecrets, postgresUrlEnv } from "./nest-secrets.ts";

/**
 * Product Nest HTTP (`apps/nest`). No `main`, no Docker/`gcloud`.
 * Paper cut 1: `invokerIamDisabled` so we can curl `/health` without a
 * Gateway. Next cut: IAM on + Google API Gateway Firebase JWT.
 */
export default class NestApi extends GCP.Run.Service<NestApi>()(
  "NestApi",
  Effect.gen(function* () {
    const images = yield* GCP.ArtifactRegistry.Repository("Images", {
      repositoryId: "nest",
      format: "DOCKER",
      description: "Product Nest API images",
    });

    const runtime = yield* GCP.IAM.ServiceAccount("NestRuntime", {
      displayName: "cravfted-nest Cloud Run",
    });

    const { postgresUrl } = yield* nestSecrets;

    yield* grantPostgresAccessor({
      id: "NestReadsPostgresUrl",
      postgresUrl,
      member: runtime.email,
    });

    return {
      serviceId: "cravfted-nest",
      invokerIamDisabled: true,
      template: {
        serviceAccount: runtime.email,
        containers: [
          {
            image: Output.interpolate`${images.registryUri}/api:latest`,
            ports: [{ containerPort: 8080 }],
            env: [
              { name: "NODE_ENV", value: "production" },
              { name: "FIREBASE_PROJECT_ID", value: "mkulima-mdogo-92c1b" },
              { name: "SYNC_PROJECTION_ENABLED", value: "false" },
              { name: "POSTGRES_POOL_MAX", value: "2" },
              // Nest production schema requires these before listen, even
              // without API Gateway (cut 2). Values must match Gateway later.
              { name: "GATEWAY_BACKEND_AUDIENCE", value: "https://cravfted-nest" },
              {
                name: "GATEWAY_SERVICE_ACCOUNT_EMAIL",
                value: "cravfted-gateway@cravfted.iam.gserviceaccount.com",
              },
              {
                name: "SERVER_URL",
                value: "https://placeholder.example.com",
              },
              {
                name: "FRONTEND_URL",
                value: "https://crafted.tigawanna.vip/",
              },
              postgresUrlEnv({ postgresUrl }),
            ],
            startupProbe: {
              httpGet: { path: "/health", port: 8080 },
              periodSeconds: 5,
              failureThreshold: 24,
            },
          },
        ],
      },
    };
  }),
  Effect.succeed({}),
) {}
