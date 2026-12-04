import * as Docker from "@alchemy.run/docker";
import * as GCP from "@alchemy.run/gcp";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const runtimeRoot = fileURLToPath(new URL("../../../../apps/gcp/runtime/", import.meta.url));

/**
 * Laptop-only: build `apps/gcp/runtime` and push `spend-guard:latest`.
 * Import from the stack only — never from a Function/class.
 */
export const spendGuardImage = Effect.gen(function* () {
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

  yield* Docker.Image("SpendGuardImage", {
    name: Output.interpolate`${images.registryUri}/spend-guard`,
    tag: "latest",
    build: {
      context: runtimeRoot,
      dockerfile: "Dockerfile",
      platform: "linux/amd64",
    },
    registry: {
      server: Output.interpolate`${images.location}-docker.pkg.dev`,
      username: "oauth2accesstoken",
      password: accessToken,
    },
  });
});
