import * as GCP from "@alchemy.run/gcp";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";

export default Alchemy.Stack(
  "Alchemy experiment",
  {
    providers: GCP.providers(),
    state: GCP.state(),
  },
  Effect.gen(function* () {
    // resources go here next
    const bucket = yield* GCP.Storage.Bucket("Bucket", {});
    // outputs to be printed on console
    return {
      bucketName: bucket.bucketName,
    };
  }),
);
