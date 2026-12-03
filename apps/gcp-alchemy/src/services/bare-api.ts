import * as Docker from "@alchemy.run/docker";
import * as GCP from "@alchemy.run/gcp";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Docker build context = the Nest app (Dockerfile lives there).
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

  // 4. Cloud Run *pulls* that image (prefer digest so :latest cannot drift)
  //    and runs Nest. PORT=8080 is injected by Cloud Run. invokerIamDisabled:
  //    learning only — curl without a Google token. Product Nest does not.
  const nest = yield* GCP.Run.Service("BareApi", {
    invokerIamDisabled: true,
    template: {
      containers: [
        {
          image: image.repoDigest ?? image.imageRef,
          ports: [{ containerPort: 8080 }],
          env: [{ name: "NODE_ENV", value: "production" }],
          startupProbe: {
            httpGet: { path: "/", port: 8080 },
            periodSeconds: 2,
            failureThreshold: 30,
          },
        },
      ],
    },
  });

  // Printed after alchemy deploy — check these with gcloud too.
  return {
    registry: images.registryUri,
    image: image.imageRef,
    url: nest.uri,
  };
});
