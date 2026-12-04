import * as Docker from "@alchemy.run/docker";
import * as GCP from "@alchemy.run/gcp";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** Monorepo root: Nest Dockerfile COPYs workspace packages. */
const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));

/**
 * Laptop-only: `gcloud auth print-access-token` + docker push.
 * Import from the stack only — never from a Function class.
 */
export const nestImage = Effect.gen(function* () {
  const images = yield* GCP.ArtifactRegistry.Repository("Images", {
    repositoryId: "nest",
    format: "DOCKER",
    description: "Product Nest API images",
  });

  const accessToken = Redacted.make(
    execFileSync("gcloud", ["auth", "print-access-token"], {
      encoding: "utf8",
    }).trim(),
  );

  const image = yield* Docker.Image("NestImage", {
    name: Output.interpolate`${images.registryUri}/api`,
    tag: "latest",
    build: {
      context: repoRoot,
      dockerfile: "apps/nest/Dockerfile",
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
