import * as Docker from "@alchemy.run/docker";
import * as GCP from "@alchemy.run/gcp";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { bareApi } from "./src/services/bare-api.ts";
import Gateway from "./src/services/gateway.ts";

// Stack = name + which clouds + where state lives + an Effect.gen.
// Docker.providers() is here because we build/push images, not only GCP APIs.
// yield* bareApi then yield* Gateway: same logical ids inside Gateway's
// construction reuse the Nest service; InvokeService then grants invoker.
export default Alchemy.Stack(
  "Alchemy experiment",
  {
    providers: Layer.mergeAll(GCP.providers(), Docker.providers()),
    state: GCP.state(),
  },
  Effect.gen(function* () {
    const api = yield* bareApi;
    const gateway = yield* Gateway;
    return {
      registry: api.registry,
      image: api.image,
      nestUrl: api.url,
      gatewayUrl: gateway.uri,
      databaseSecretId: api.databaseSecretId,
    };
  }),
);
