import * as Docker from "@alchemy.run/docker";
import * as GCP from "@alchemy.run/gcp";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { weeklyCompactor } from "./src/compactor/weekly-compactor.ts";
import { firebaseGateway } from "./src/gateway/firebase-gateway.ts";
import NestApi from "./src/nest/nest-api.ts";
import { GCP_PROJECT_ID } from "./src/spend-guard/names.ts";
import { spendGuard } from "./src/spend-guard/spend-guard.ts";

// User ADC: Billing Budgets refuses calls without a quota project.
process.env.GOOGLE_CLOUD_QUOTA_PROJECT ??= GCP_PROJECT_ID;
process.env.GOOGLE_CLOUD_PROJECT ??= GCP_PROJECT_ID;

// Cut 1 Nest + cut 2 Gateway + cut 3 job + cut 4 spend-guard. README.md.
// Images are built inside the services that run them (pinned by digest).
export default Alchemy.Stack(
  "Cravfted backend on GCP",
  {
    providers: Layer.mergeAll(GCP.providers(), Docker.providers()),
    state: GCP.state(),
  },
  Effect.gen(function* () {
    const nest = yield* NestApi;
    const gateway = yield* firebaseGateway;
    const compaction = yield* weeklyCompactor;
    const guard = yield* spendGuard;
    return {
      nestUrl: nest.uri,
      gatewayUrl: gateway.gatewayUrl,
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
