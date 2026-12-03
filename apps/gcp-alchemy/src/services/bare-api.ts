import * as Docker from "@alchemy.run/docker";
import * as GCP from "@alchemy.run/gcp";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { bareApiSecrets } from "./bare-api-secrets.ts";

// Docker build *context* = the Nest app folder. The Dockerfile lives there
// (`apps/bare-api/Dockerfile`). Alchemy runs `docker build` with that
// directory as `.`, so COPY package.json etc. are relative to Nest, not
// to gcp-alchemy.
const bareApiDir = fileURLToPath(new URL("../../../bare-api", import.meta.url));

export const bareApi = Effect.gen(function* () {
  // 1. Shelf in GCP for container images. Not the running API — just a Docker
  //    repo. registryUri looks like europe-west3-docker.pkg.dev/<project>/bare-api
  const images = yield* GCP.ArtifactRegistry.Repository("Images", {
    repositoryId: "bare-api",
    format: "DOCKER",
    description: "Learning stack: Nest books API images",
  });

  // 2. Docker login for that registry. Artifact Registry does not take a
  //    username/password you invent. It wants Google's OAuth access token:
  //    username is the literal "oauth2accesstoken", password is the token
  //    `gcloud auth print-access-token` prints (same account as the Alchemy
  //    GCP profile). Redacted.make hides it from plans/logs. This runs on
  //    *your laptop at deploy time* so Alchemy can `docker push`. Cloud Run
  //    later pulls with its own service account — it never sees this token.
  const accessToken = Redacted.make(
    execFileSync("gcloud", ["auth", "print-access-token"], {
      encoding: "utf8",
    }).trim(),
  );

  // 3. Build apps/bare-api/Dockerfile (linux/amd64 = Cloud Run's CPU) and
  //    push it *into* the repo from step 1 as …/bare-api/books:latest.
  //    Output.interpolate: registryUri is not a plain string until deploy.
  const image = yield* Docker.Image("BareApiImage", {
    name: Output.interpolate`${images.registryUri}/books`,
    tag: "latest",
    build: {
      context: bareApiDir,
      platform: "linux/amd64",
    },
    registry: {
      server: Output.interpolate`${images.location}-docker.pkg.dev`,
      username: "oauth2accesstoken",
      password: accessToken,
    },
  });

  // 4. Our own runtime SA (not the project default). We grant it
  //    secretAccessor *before* Cloud Run starts, so the revision can read
  //    DATABASE_URL on first boot.
  const runtime = yield* GCP.IAM.ServiceAccount("BareApiRuntime", {
    displayName: "bare-api Cloud Run",
  });

  // 5. Secret Manager container (payload is added with gcloud, not here).
  const { databaseUrl } = yield* bareApiSecrets;

  yield* GCP.IAM.Member("BareApiReadsDatabaseUrl", {
    kind: "secretmanager.secret",
    name: databaseUrl.name,
    role: "roles/secretmanager.secretAccessor",
    member: Output.interpolate`serviceAccount:${runtime.email}`,
  });

  // 6. Cloud Run *pulls* that image (prefer digest so :latest cannot drift)
  //    and runs Nest. PORT=8080 is injected by Cloud Run.
  //    IAM private: no invokerIamDisabled. Curl to nest.uri is 403.
  //    Only the gateway SA (InvokeService) gets run.invoker.
  //    Ingress stays ALL — a gateway cannot reach internal-only Run.
  const nest = yield* GCP.Run.Service("BareApi", {
    template: {
      serviceAccount: runtime.email,
      containers: [
        {
          image: image.repoDigest ?? image.imageRef,
          ports: [{ containerPort: 8080 }],
          env: [
            { name: "NODE_ENV", value: "production" },
            {
              name: "DATABASE_URL",
              valueSource: {
                secretKeyRef: { secret: databaseUrl.secretId, version: "latest" },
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
  });

  // Printed after alchemy deploy — ping gatewayUrl, not nestUrl.
  return {
    nest,
    registry: images.registryUri,
    image: image.imageRef,
    url: nest.uri,
    databaseSecretId: databaseUrl.secretId,
  };
});
