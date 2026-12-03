# `@repo/gcp-alchemy`

Live deploy log for product Nest on GCP with Alchemy. We are still in the
storm (Gateway and spend-guard not applied; compaction is in the stack,
paused/dry-run). Keep new lessons **here** until the topology is boring;
then split a how-to-deploy doc.

Paper-cut order is below. Pre-product Function experiments:
[baby-steps.md](./baby-steps.md) — do not copy that Function into product.

```sh
# Docker on, gcloud logged in, secret version on cravfted-postgres-url
pnpm alchemy:deploy
# nestUrl from the printout — do not hardcode the run.app host
curl "$NEST_URL/health"   # { "status": "ok" }
curl "$NEST_URL/ready"    # 503 until Postgres is real
```

Stack: `alchemy.run.ts` — `GCP.state()` + `GCP.providers()` +
`Docker.providers()`, `nestImage` then `NestApi`. State:
`gs://alchemy-state-cravfted/`. Image context is the **repo root**
(`apps/nest/Dockerfile`). Same stack name updates. Destroy wipes Run,
registry, SAs, and **adopted** resources this stack owns (including
Postgres and compaction SAs).

## Cut 1 (landed 2026-12-03) — Nest HTTP only

`cravfted-nest`, Artifact Registry `nest/api:latest`,
`invokerIamDisabled: true` so curl works without a Gateway. Probe
`GET /health` on 8080 (no DB).

| Resource          | Alchemy id             | GCP                                 |
| ----------------- | ---------------------- | ----------------------------------- |
| Artifact Registry | `Images`               | `nest` (Docker)                     |
| Image build/push  | `NestImage`            | laptop Docker, repo-root context    |
| Runtime SA        | `NestRuntime`          | Cloud Run identity                  |
| Secret            | `PostgresUrl`          | adopt `cravfted-postgres-url`       |
| Accessor          | `NestReadsPostgresUrl` | `secretAccessor` for the runtime SA |
| Cloud Run         | `NestApi`              | `cravfted-nest`                     |

See **Adopting existing GCP resources** below. Empty `latest` still
refuses Cloud Run. Production env rejects localhost Postgres URLs.

### Env that boots (`src/services/nest-api.ts`)

Cloud Run injects `PORT`. Nest production schema still requires Gateway
fields **before listen**, even with no API Gateway yet.

| Name                            | Value                                               |
| ------------------------------- | --------------------------------------------------- |
| `NODE_ENV`                      | `production`                                        |
| `FIREBASE_PROJECT_ID`           | `mkulima-mdogo-92c1b`                               |
| `SYNC_PROJECTION_ENABLED`       | `false`                                             |
| `POSTGRES_POOL_MAX`             | `2`                                                 |
| `GATEWAY_BACKEND_AUDIENCE`      | `https://cravfted-nest`                             |
| `GATEWAY_SERVICE_ACCOUNT_EMAIL` | `cravfted-gateway@cravfted.iam.gserviceaccount.com` |
| `SERVER_URL`                    | HTTPS non-loopback (placeholder until Gateway URL)  |
| `FRONTEND_URL`                  | public web origin                                   |
| `POSTGRES_URL`                  | Secret Manager `latest`                             |

`ports: [{ containerPort: 8080 }]`. Do **not** put `PORT` in Cloud Run
`env`. Dockerfile `ENV PORT=8080` is image env — that is fine.

`GATEWAY_*` is an **inbound trust allowlist**, not Nest calling Gateway.
The hop is still Gateway → Nest (`run.invoker` / InvokeService). Nest
only checks: if a request claims to be a Gateway hop (Google ID token +
`X-Apigateway-Api-Userinfo`), which SA and `aud` to believe. Cut 1
stamps placeholders so production validation can start; cut 2 must match
the real Gateway SA and `jwtAudience`.

### What we got wrong

| Symptom                                                                              | Bad assumption                         | Reality                                                                                                                                |
| ------------------------------------------------------------------------------------ | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `Transport error` GET GCS `alchemy-state-cravfted` + OTEL `otel.alchemy.run` timeout | Stack or bucket is broken              | **Network.** OTEL is telemetry only. Planning never applied. Bucket already existed. Retry when `storage.googleapis.com` is reachable. |
| `BadRequest` reserved env `PORT`                                                     | Nest needs `PORT=8080` in the Run spec | Cloud Run **owns** `PORT`. Spec env must not set it.                                                                                   |
| `StateStoreError` GCS lock lost mid-run                                              | Separate state corruption              | **Follow-on.** NestApi already failed; `NestImage` ran ~19m; lock TTL expired. Wait or drop the lock, deploy again.                    |
| `OperationFailed` startup probe                                                      | Image / probe / Postgres               | Nest **exit(1)** before listen. Logs: `GATEWAY_BACKEND_AUDIENCE` and `GATEWAY_SERVICE_ACCOUNT_EMAIL` required in production.           |
| `OwnedBySomeoneElse` `CompactorRuntime` / `WeeklyCompactorScheduler`                 | First Alchemy cut 3 create is a no-op  | Those **account ids** already existed (console, gcloud, or another tool). Plan refuses until `adopt(true)` on **that** resource.       |

Probe logs (not Alchemy stderr):

```sh
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="cravfted-nest"' \
  --project=cravfted --limit=30 \
  --format='value(timestamp,severity,textPayload,jsonPayload.message)'
```

Also remember from landing (still true):

- Docker/`gcloud` only in files the **stack** imports — never in a
  Function/class that re-runs at container boot.
- Secret **version** before Cloud Run `secretKeyRef`.
- Do not put `GCP.Function` in `alchemy.run.ts` as the product JWT door.

## Adopting existing GCP resources

Alchemy state is **this stack**. A resource that already exists in the
project with the **same physical name** (and region/location we want)
is not “ours” until we adopt it. Plan then fails with
`OwnedBySomeoneElse: … exists in the cloud but is not owned by this
stack/stage/logical-id`.

Adopt when **all** of these are true:

- Names match what the stack would create (`accountId`, `jobId`,
  `secretId`, Cloud Run Job id, Scheduler id).
- Same project and location (Jobs: **europe-west3**; Scheduler follows
  the stack region).
- We know who created it originally (console, gcloud, Pulumi, a prior
  experiment) and we **want this stack to own it going forward**.

Do **not** invent a second SA/job with a different name to dodge the
error. Wrap **that** effect in `adopt(true)` — not
`alchemy deploy --adopt` (global adopt is too wide). If the name is
free, Alchemy **creates**; `adopt(true)` is only required when the
cloud object already exists. Cut 3 (2026-12-03): SAs were adopted; the
Cloud Run Job, Scheduler job, and IAM members were **created**.

`alchemy destroy` deletes adopted objects this stack now owns. Do not
adopt a secret or SA you are not willing to lose on destroy.

## Cut 2 — Google API Gateway + Firebase JWT

Default-deny OpenAPI (`apps/gcp/lib/api-gateway/policy.ts` +
`transformOpenApi`). Gateway in **europe-west1**. Nest IAM **on**; only
Gateway SA `run.invoker`. Unsigned calls die at Gateway except public
ops (`/health`, `/ready`, docs, waitlist POST, public resume GET).

Gateway checks iss/aud/exp/signature. **Not** custom claims (`premium`).
Nest still does roles/waitlist/credits.

Alchemy has `ApisConfig` only — expect **gcloud** for Api + Gateway +
`--enable-streaming`. Then `VITE_NEST_API_URL` = Gateway URL. Keep
`GATEWAY_*` already on Nest; they must match. Drop
`invokerIamDisabled`. Do not reintroduce `GCP.Function` as the JWT
front door.

## Cut 3 (landed 2026-12-03) — Event-log compaction, not a second HTTP Nest

Alchemy: `event-log-compactor.ts` + `weekly-compactor.ts`. Same Nest
image (`Images` / `api:latest`), **Job** with `command: ["node"]` and
`args: ["apps/nest/dist/jobs/event-log-compaction/main.js"]`. That job
schema is Postgres + compaction bounds only — do **not** copy Nest HTTP
env (`PORT`, `GATEWAY_*`, Firebase). Jobs have no `*.run.app` URL and
no HTTP probe.

| Resource        | Alchemy id                  | GCP                                              |
| --------------- | --------------------------- | ------------------------------------------------ |
| Job SA          | `CompactorRuntime`          | `cravfted-compactor` (not NestRuntime)           |
| Secret accessor | `CompactorReadsPostgresUrl` | same adopted `PostgresUrl`                       |
| Cloud Run Job   | `EventLogCompactor`         | `cravfted-event-log-compactor`                   |
| Scheduler SA    | `WeeklyCompactorScheduler`  | `cravfted-compactor-scheduler`                   |
| Job invoker     | `SchedulerRunsCompactor`    | `roles/run.invoker` on the **job**               |
| Cloud Scheduler | `WeeklyCompactor`           | `cravfted-weekly-compactor`, `0 3 * * 0` Etc/UTC |

Defaults: `taskCount: 1`, `maxRetries: 0`, `timeout: 300s`,
`POSTGRES_POOL_MAX=1`, `COMPACTION_DRY_RUN=true`, schedule **paused**.
Scheduler `attemptDeadline` is 60s (API call only). Unpause and turn
dry-run off only after a manual `gcloud run jobs execute` looks right.

### Job / Scheduler deploy quirks

- **Service vs Job.** `GCP.Run.Service` (`NestApi`) is HTTP. `GCP.Run.Job`
  is one-shot; Scheduler POSTs
  `https://run.googleapis.com/v2/${job.name}:run`. There is no
  `nestUrl`-style host for the job.
- **Do not reuse NestRuntime.** Compactor SA is `cravfted-compactor`.
  Scheduler SA is `cravfted-compactor-scheduler` and gets
  `roles/run.invoker` on the **job** only — not `secretAccessor`.
- **IAM members create even when SAs are adopted.**
  `CompactorReadsPostgresUrl` and `SchedulerRunsCompactor` were new
  bindings on this deploy.
- **Scheduler create is slow** (~15s here) vs Job (~3s). Enable
  `cloudscheduler.googleapis.com` if create fails on API.
- **Paused + dry-run** is the landed default. Cron does not fire until
  you unpause; even then `COMPACTION_DRY_RUN=true` does not mutate.
- **Image push still runs** when Nest HTTP is unchanged (`NestImage`
  updated while `NestApi` was no change). The job uses the same
  `api:latest` tag.

Landed stack printout: `compactorJobId: cravfted-event-log-compactor`,
`weeklyScheduleId: cravfted-weekly-compactor`,
`weeklySchedulePaused: true`.

Manual execute (does not need the cron):

```sh
gcloud run jobs execute cravfted-event-log-compactor --region=europe-west3 --project=cravfted
```

## Cut 4 — Spend-guard / budget

Pulumi `lib/spend-guard` + `runtime/`. After Nest + JWT Gateway are boring.
