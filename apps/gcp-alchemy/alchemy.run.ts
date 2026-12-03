import * as Docker from "@alchemy.run/docker";
import * as GCP from "@alchemy.run/gcp";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import NestApi from "./src/services/nest-api.ts";
import { nestImage } from "./src/services/nest-image.ts";

// Cut 1 landed (README.md). No Function gateway. Next: API Gateway JWT.
export default Alchemy.Stack(
  "Cravfted backend on GCP",
  {
    providers: Layer.mergeAll(GCP.providers(), Docker.providers()),
    state: GCP.state(),
  },
  Effect.gen(function* () {
    yield* nestImage;
    const nest = yield* NestApi;
    return {
      nestUrl: nest.uri,
      nestServiceId: nest.serviceId,
    };
  }),
);
