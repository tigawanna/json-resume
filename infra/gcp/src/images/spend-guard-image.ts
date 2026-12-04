import * as Docker from "@alchemy.run/docker";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import { fileURLToPath } from "node:url";
import { imagesRepository, pinnedImageRef, registryPushToken } from "./repository.ts";

const spendGuardRoot = fileURLToPath(new URL("../../spend-guard/", import.meta.url));

/** Laptop-only build + push of the Go `infra/gcp/spend-guard` as `spend-guard`. */
export const spendGuardImage = Effect.gen(function* () {
  const images = yield* imagesRepository;
  const password = yield* registryPushToken;

  const image = yield* Docker.Image("SpendGuardImage", {
    name: Output.interpolate`${images.registryUri}/spend-guard`,
    tag: "latest",
    build: {
      context: spendGuardRoot,
      dockerfile: "Dockerfile",
      platform: "linux/amd64",
    },
    registry: {
      server: Output.interpolate`${images.location}-docker.pkg.dev`,
      username: "oauth2accesstoken",
      password,
    },
  });

  return { images, image, imageRef: pinnedImageRef({ image }) };
});
