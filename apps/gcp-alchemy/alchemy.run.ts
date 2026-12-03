import * as Docker from "@alchemy.run/docker";
import * as GCP from "@alchemy.run/gcp";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import NestApi from "./src/services/nest-api.ts";
import { nestImage } from "./src/services/nest-image.ts";
import { weeklyCompactor } from "./src/services/weekly-compactor.ts";

// Cut 1 Nest HTTP + cut 3 job/schedule. No Function gateway. README.md.
export default Alchemy.Stack(
  "Cravfted backend on GCP",
  {
    providers: Layer.mergeAll(GCP.providers(), Docker.providers()),
    state: GCP.state(),
  },
  Effect.gen(function* () {
    yield* nestImage;
    const nest = yield* NestApi;
    const compaction = yield* weeklyCompactor;
    return {
      nestUrl: nest.uri,
      nestServiceId: nest.serviceId,
      compactorJobId: compaction.job.jobId,
      weeklyScheduleId: compaction.schedule.jobId,
      weeklySchedulePaused: compaction.schedule.paused,
    };
  }),
);
