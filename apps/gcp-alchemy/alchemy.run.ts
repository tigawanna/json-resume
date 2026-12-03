import * as Docker from "@alchemy.run/docker";
import * as GCP from "@alchemy.run/gcp";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { nestImage } from "./src/services/bare-api-image.ts";
import BareApi from "./src/services/bare-api.ts";
import Gateway from "./src/services/gateway.ts";

// Stack = name + which clouds + where state lives + an Effect.gen.
// Docker.providers() is here because we build/push images, not only GCP APIs.
// Push Nest first (gcloud on the laptop). Then BareApi. Then Gateway.
// InvokeService(BareApi) re-runs the BareApi class Effect in the Function
// container — that class must stay free of gcloud/Docker.
export default Alchemy.Stack(
  "Alchemy experiment",
  {
    providers: Layer.mergeAll(GCP.providers(), Docker.providers()),
    state: GCP.state(),
  },
  Effect.gen(function* () {
    yield* nestImage;
    const api = yield* BareApi;
    const gateway = yield* Gateway;
    return {
      nestUrl: api.uri,
      gatewayUrl: gateway.uri,
      nestServiceId: api.serviceId,
    };
  }),
);
