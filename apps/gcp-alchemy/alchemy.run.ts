import * as Docker from "@alchemy.run/docker";
import * as GCP from "@alchemy.run/gcp";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import NestApi from "./src/services/nest-api.ts";
import { nestImage } from "./src/services/nest-image.ts";
import { spendGuardImage } from "./src/services/spend-guard-image.ts";
import { GCP_PROJECT_ID } from "./src/services/spend-guard-names.ts";
import { spendGuard } from "./src/services/spend-guard.ts";
import { weeklyCompactor } from "./src/services/weekly-compactor.ts";

// User ADC: Billing Budgets refuses calls without a quota project.
process.env.GOOGLE_CLOUD_QUOTA_PROJECT ??= GCP_PROJECT_ID;
process.env.GOOGLE_CLOUD_PROJECT ??= GCP_PROJECT_ID;

// Cut 1 Nest HTTP + cut 3 job/schedule + cut 4 spend-guard. README.md.
export default Alchemy.Stack(
  "Cravfted backend on GCP",
  {
    providers: Layer.mergeAll(GCP.providers(), Docker.providers()),
    state: GCP.state(),
  },
  Effect.gen(function* () {
    yield* nestImage;
    yield* spendGuardImage;
    const nest = yield* NestApi;
    const compaction = yield* weeklyCompactor;
    const guard = yield* spendGuard;
    return {
      nestUrl: nest.uri,
      nestServiceId: nest.serviceId,
      compactorJobId: compaction.job.jobId,
      weeklyScheduleId: compaction.schedule.jobId,
      weeklySchedulePaused: compaction.schedule.paused,
      spendGuardUrl: guard.service.uri,
      spendGuardServiceId: guard.service.serviceId,
      budgetId: guard.budgetId,
      spendGuardSubscriptionId: guard.subscription.subscriptionId,
    };
  }),
);
