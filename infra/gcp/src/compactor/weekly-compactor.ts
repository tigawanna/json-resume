import * as GCP from "@alchemy.run/gcp";
import { adopt } from "alchemy/AdoptPolicy";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import EventLogCompactor from "./event-log-compactor.ts";

/**
 * Sunday 03:00 UTC POST to Cloud Run Jobs `:run`. Starts **paused**.
 * Scheduler SA gets `run.invoker` on the job only — not `secretAccessor`.
 * `attemptDeadline` is the Scheduler → Jobs API call, not the job's 300s.
 */
export const weeklyCompactor = Effect.gen(function* () {
  // Adopt if the GCP names already exist in this project/region.
  const job = yield* EventLogCompactor.pipe(adopt(true));

  const scheduler = yield* GCP.IAM.ServiceAccount("WeeklyCompactorScheduler", {
    accountId: "cravfted-compactor-scheduler",
    displayName: "cravfted weekly compactor scheduler",
  }).pipe(adopt(true));

  yield* GCP.IAM.Member("SchedulerRunsCompactor", {
    kind: "run.job",
    name: job.name,
    role: "roles/run.invoker",
    member: Output.interpolate`serviceAccount:${scheduler.email}`,
  });

  const schedule = yield* GCP.CloudScheduler.Job("WeeklyCompactor", {
    jobId: "cravfted-weekly-compactor",
    schedule: "0 3 * * 0",
    timeZone: "Etc/UTC",
    paused: true,
    attemptDeadline: "60s",
    retryConfig: { retryCount: 0 },
    description: "Weekly event-log compaction; paused and dry-run until proven",
    httpTarget: {
      uri: Output.interpolate`https://run.googleapis.com/v2/${job.name}:run`,
      httpMethod: "POST",
      body: "{}",
      headers: { "Content-Type": "application/json" },
      oauthToken: {
        serviceAccountEmail: scheduler.email,
        scope: "https://www.googleapis.com/auth/cloud-platform",
      },
    },
  }).pipe(adopt(true));

  return { job, schedule };
});
