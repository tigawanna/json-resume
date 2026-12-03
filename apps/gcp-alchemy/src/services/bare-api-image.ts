import * as Docker from "@alchemy.run/docker";
import * as GCP from "@alchemy.run/gcp";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const bareApiDir = fileURLToPath(new URL("../../../bare-api", import.meta.url));

/**
 * Laptop-only: `gcloud auth print-access-token` + docker push.
 * Import this from the stack, never from Gateway. Gateway construction
 * re-runs in Cloud Run; there is no gcloud there (spawnSync ENOENT).
 */
export const nestImage = Effect.gen(function* () {
  const images = yield* GCP.ArtifactRegistry.Repository("Images", {
    repositoryId: "bare-api",
    format: "DOCKER",
    description: "Learning stack: Nest books API images",
  });

  const accessToken = Redacted.make(
    execFileSync("gcloud", ["auth", "print-access-token"], {
      encoding: "utf8",
    }).trim(),
  );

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

  return { images, image };
});
