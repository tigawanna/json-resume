import * as Docker from "@alchemy.run/docker";
import * as GCP from "@alchemy.run/gcp";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { bareApi } from "./src/services/bare-api.ts";

export default Alchemy.Stack(
  "Alchemy experiment",
  {
    providers: Layer.mergeAll(GCP.providers(), Docker.providers()),
    state: GCP.state(),
  },
  Effect.gen(function* () {
    return yield* bareApi;
  }),
);
