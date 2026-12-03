import * as GCP from "@alchemy.run/gcp";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import { bareApiSecrets } from "./bare-api-secrets.ts";

/**
 * Nest Cloud Run class. Gateway `InvokeService(BareApi)` *is* yielding this
 * class (it is an Effect). So this file must not spawn `gcloud` or Docker.
 * The image is `:latest` in the same Artifact Registry the stack pushes.
 */
export default class BareApi extends GCP.Run.Service<BareApi>()(
  "BareApi",
  Effect.gen(function* () {
    const images = yield* GCP.ArtifactRegistry.Repository("Images", {
      repositoryId: "bare-api",
      format: "DOCKER",
      description: "Learning stack: Nest books API images",
    });

    const runtime = yield* GCP.IAM.ServiceAccount("BareApiRuntime", {
      displayName: "bare-api Cloud Run",
    });

    const { databaseUrl } = yield* bareApiSecrets;

    yield* GCP.IAM.Member("BareApiReadsDatabaseUrl", {
      kind: "secretmanager.secret",
      name: databaseUrl.name,
      role: "roles/secretmanager.secretAccessor",
      member: Output.interpolate`serviceAccount:${runtime.email}`,
    });

    return {
      serviceId: "bare-api",
      template: {
        serviceAccount: runtime.email,
        containers: [
          {
            image: Output.interpolate`${images.registryUri}/books:latest`,
            ports: [{ containerPort: 8080 }],
            env: [
              { name: "NODE_ENV", value: "production" },
              {
                name: "DATABASE_URL",
                valueSource: {
                  secretKeyRef: {
                    secret: databaseUrl.secretId,
                    version: "latest",
                  },
                },
              },
            ],
            startupProbe: {
              httpGet: { path: "/", port: 8080 },
              periodSeconds: 2,
              failureThreshold: 30,
            },
          },
        ],
      },
    };
  }),
  Effect.succeed({}),
) {}
