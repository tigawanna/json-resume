# Production GCP (`@repo/gcp`)

> **This is the production GCP app.** Alchemy deploys Nest, API Gateway, and
> related Cloud Run jobs. Do not confuse it with the Pulumi experiment in
> [`infra/experimental-gcp-pulumi`](../experimental-gcp-pulumi/README.md) or
> the AWS CDK experiment in [`infra/experimental-aws-cdk`](../experimental-aws-cdk/README.md).
> Do not run `alchemy deploy` / destroy unless the user explicitly authorizes it.

Live deploy log for product Nest on GCP with Alchemy. We are still in the
storm (Gateway `/health` 200; web not pointed; compaction paused/dry-run;
spend-guard landed).
Keep new lessons **here** until the topology is boring; then split a
how-to-deploy doc.

Paper-cut order is below. Pre-product Function experiments:
[baby-steps.md](./baby-steps.md) — do not copy that Function into product.

```sh
# Docker on, gcloud logged in, secret version on cravfted-postgres-url
# From repo root: push images first (one at a time), then Alchemy
pnpm gcp:images:push
pnpm gcp:deploy
# GitHub Actions: docs/ci.md (WIF, admin profile, pnpm gcp:github).
# CI must use --stage live_dennis. Do not alchemy destroy from Actions.
# or both: pnpm gcp:release
# After cut 2: curl **gatewayUrl**, not nestUrl
curl "$GATEWAY_URL/health"   # { "status": "ok" }
curl "$NEST_URL/health"      # 403 — IAM; only the Gateway service account
```

Stack: `alchemy.run.ts` — `GCP.state()` + `GCP.providers()` +
`Docker.providers()`, `nestImage` then `NestApi`. State:
`gs://alchemy-state-cravfted/`. Image context is the **repo root**
(`apps/nest/Dockerfile`). Same stack name updates. Destroy wipes Run,
registry, service accounts, and **adopted** resources this stack owns
(including Postgres and compaction service accounts).

## Cut 1 (landed 2026-12-03) — Nest HTTP only

`cravfted-nest`, Artifact Registry `nest/api:latest`. Cut 2 turns
**IAM on** — curl `nestUrl` without a Gateway token is 403. Probe
`GET /health` on 8080 (no DB).

| Resource                | Alchemy id             | GCP                                              |
| ----------------------- | ---------------------- | ------------------------------------------------ |
| Artifact Registry       | `Images`               | `nest` (Docker)                                  |
| Image build/push        | `NestImage`            | laptop Docker, repo-root context                 |
| Runtime service account | `NestRuntime`          | Cloud Run identity                               |
| Secret                  | `PostgresUrl`          | adopt `cravfted-postgres-url`                    |
| Accessor                | `NestReadsPostgresUrl` | `secretAccessor` for the runtime service account |
| Cloud Run               | `NestApi`              | `cravfted-nest`                                  |

See **Adopting existing GCP resources** below. Empty `latest` still
refuses Cloud Run. Production env rejects localhost Postgres URLs.

### Env that boots (`src/nest/nest-api.ts`)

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
| `SERVER_URL`                    | `GATEWAY_URL` (API Gateway hostname)                |
| `FRONTEND_URL`                  | public web origin                                   |
| `POSTGRES_URL`                  | Secret Manager `latest`                             |

`ports: [{ containerPort: 8080 }]`. Do **not** put `PORT` in Cloud Run
`env`. Dockerfile `ENV PORT=8080` is image env — that is fine.

`GATEWAY_*` is an **inbound trust allowlist**, not Nest calling Gateway.
The hop is still Gateway → Nest (`run.invoker` / InvokeService). Nest
only checks: if a request claims to be a Gateway hop (Google ID token +
`X-Apigateway-Api-Userinfo`), which service account and `aud` to believe.
Cut 1 stamps placeholders so production validation can start; cut 2 must
match the real Gateway service account and `jwtAudience`.

### What we got wrong

| Symptom                                                                              | Bad assumption                         | Reality                                                                                                                                              |
| ------------------------------------------------------------------------------------ | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Transport error` GET GCS `alchemy-state-cravfted` + OTEL `otel.alchemy.run` timeout | Stack or bucket is broken              | **Network.** OTEL is telemetry only. Planning never applied. Bucket already existed. Retry when `storage.googleapis.com` is reachable.               |
| `BadRequest` reserved env `PORT`                                                     | Nest needs `PORT=8080` in the Run spec | Cloud Run **owns** `PORT`. Spec env must not set it.                                                                                                 |
| `StateStoreError` GCS lock lost mid-run                                              | Separate state corruption              | **Follow-on.** NestApi already failed; `NestImage` ran ~19m; lock TTL expired. Wait or drop the lock, deploy again.                                  |
| `OperationFailed` startup probe                                                      | Image / probe / Postgres               | Nest **exit(1)** before listen. Logs: `GATEWAY_BACKEND_AUDIENCE` and `GATEWAY_SERVICE_ACCOUNT_EMAIL` required in production.                         |
| `OwnedBySomeoneElse` `CompactorRuntime` / `WeeklyCompactorScheduler`                 | First Alchemy cut 3 create is a no-op  | Those **account ids** already existed (console, gcloud, or another tool). Plan refuses until `adopt(true)` on **that** resource.                     |
| Cannot coerce `Project.lookup` Output `.stack` to a string                           | Lookup the project number at plan time | Lookup is a phantom resource in state. Stamp `GCP_PROJECT_NUMBER` (`1039119674459`) in `spend-guard-names.ts`.                                       |
| Docker context `…/gcp/runtime` missing                                               | URL from `src/images/` skips `apps/`   | Context is `apps/infra/gcp/runtime` (`../../runtime/` from the image file).                                                                          |
| `IamMemberNotFound` `service-…@gcp-sa-billing` / identity create INVALID_ARGUMENT    | Mint `gcp-sa-billing` like Pub/Sub     | `cloudbilling.googleapis.com` is not a service producer. Publisher is `billing-budget-alert@system.gserviceaccount.com` (Budget API also grants it). |
| `Forbidden` Billing Budgets / ADC quota project                                      | Project id on the stack is enough      | User ADC needs `GOOGLE_CLOUD_QUOTA_PROJECT=cravfted` (set in `alchemy.run.ts`). Nested Run/Sub fails were follow-ons.                                |
| Gen2 memory below 512 Mi with CPU always allocated                                   | Pulumi 256Mi is valid on Alchemy       | Alchemy GEN2 defaults unthrottled CPU. Spend-guard memory limit is **512Mi**.                                                                        |
| `DestroyError` leftover `MonthlyProjectBudget`                                       | Dropping it from the stack deletes GCP | Alchemy still tried the Billing Budgets API. `alchemy state delete …/MonthlyProjectBudget` drops **state only**; the gcloud budget stays.            |
| `Cannot convert to service config` (OpenAPI)                                         | Nest Swagger is Gateway-ready          | Converter is OpenAPI **3.0** ESP. See Cut 2 table.                                                                                                   |
| Gateway `create` ALREADY_EXISTS after `update` ABORTED                               | Describe-then-update-or-create         | Name exists while **CREATING**. Wait for **ACTIVE**; do not create in the catch.                                                                     |
| GCS `Decode error` `FirebaseApiConfig.json` / lease `Transport error`                | Config resource is gone                | State object in the bucket is truncated after a long Gateway wait. Retry; do not `alchemy destroy`.                                                  |
| `config is in use … [cravfted-gateway]` + Gateway `/health` 401                      | Alchemy can patch OpenAPI in place     | See **Cut 2 — config replace**. Nest `run.app` 403 is IAM, not a crash.                                                                              |

Probe logs (not Alchemy stderr):

```sh
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="cravfted-nest"' \
  --project=cravfted --limit=30 \
  --format='value(timestamp,severity,textPayload,jsonPayload.message)'
```

### Tips for later

- `adopt(true)` **on the one effect**, never `alchemy deploy --adopt`. If
  the GCP name is free, Alchemy creates; adopt only when the object
  already exists and we know who made it.
- `Output.interpolate` **only on resource fields** (`email`, `name`,
  `uri`). A mapped Output (`Output.map` of a lookup) cannot go inside
  interpolate — compose the whole string in one `map`, or stamp a
  constant.
- **Do not** `Project.lookup`**.** Alchemy treats it as a resource and then
  stringifies `.stack` for GCS state keys. Stamp `GCP_PROJECT_NUMBER`.
- `fileURLToPath` **from** `src/images/`**:** `../../../../` is the repo
  root. Spend-guard context is `../../spend-guard/`.
- `cloudbilling.googleapis.com` **is not a service producer.** Do not
  `gcloud beta services identity create` for it. Budget Pub/Sub
  publisher is `billing-budget-alert@system.gserviceaccount.com`.
- **Do not declare** `GCP.BillingBudgets.BillingBudget`**.** Distilled does
  not send a quota project on user ADC. Own the budget with gcloud
  (`--billing-project=cravfted`); stamp `BUDGET_ID`. Create is
  amount-only; filter uses `projects/cravfted` (id, not number); Pub/Sub
  attach **after** topic IAM.
- **Leftover Alchemy resource:** `alchemy state delete "Cravfted backend on GCP/live_dennis/<id>"` drops **state**. It does
  not delete GCP. `alchemy destroy` **does** delete adopted objects.
- **Gen2 + CPU always allocated** needs **512Mi**. Pulumi’s 256Mi is
  not valid under Alchemy’s default CPU mode.
- **Cloud Run owns** `PORT`**.** Image `ENV PORT=8080` is fine; spec env is
  not.
- **Follow-on failures** (GCS lock, Billing 403 on Run/Sub) often mean
  the first resource failed. Fix that, retry.
- **Non-interactive apply:** `pnpm alchemy deploy --yes`.
- **API Gateway OpenAPI is 3.0 ESP**, not Nest Swagger 3.1. Transform in
  `src/gateway/openapi/` (`sanitize.ts` + `transform.ts`).
- **gcloud Gateway create vs update:** `--enable-streaming` is create-only.
  If `state=CREATING`, wait. `update` ABORTED must not fall through to
  `create`.
- **Never reuse one** `apiConfigId` **across OpenAPI changes.** Documents are
  immutable. Same id → Alchemy `deleteFirst` → GCP `config is in use`.
  Hash the spec, gcloud-create + attach, then let Alchemy GC the old id.
  Do not `gcloud api-configs delete cravfted-v1` while the gateway still
  lists it.
- **Secret** `latest` **is frozen at Cloud Run instance start.** A new Secret
  Manager version does not refresh Nest until a new revision/instance.
  `PostgresUrl` **no change** in Alchemy is expected.
- Docker/`gcloud` only in files the **stack** imports — never in a
  Function/class that re-runs at container boot. Secret **version**
  before `secretKeyRef`. No `GCP.Function` as the product JWT door.

## Adopting existing GCP resources

Alchemy state is **this stack**. A resource that already exists in the
project with the **same physical name** (and region/location we want)
is not “ours” until we adopt it. Plan then fails with
`OwnedBySomeoneElse: … exists in the cloud but is not owned by this stack/stage/logical-id`.

Adopt when **all** of these are true:

- Names match what the stack would create (`accountId`, `jobId`,
  `secretId`, Cloud Run Job id, Scheduler id).
- Same project and location (Jobs: **europe-west3**; Scheduler follows
  the stack region).
- We know who created it originally (console, gcloud, Pulumi, a prior
  experiment) and we **want this stack to own it going forward**.

Do **not** invent a second service account/job with a different name to
dodge the error. Wrap **that** effect in `adopt(true)` — not
`alchemy deploy --adopt` (global adopt is too wide). If the name is
free, Alchemy **creates**; `adopt(true)` is only required when the
cloud object already exists. Cut 3 (2026-12-03): service accounts were
adopted; the Cloud Run Job, Scheduler job, and IAM members were
**created**.

`alchemy destroy` deletes adopted objects this stack now owns. Do not
adopt a secret or service account you are not willing to lose on
destroy.

## Cut 2 — Google API Gateway + Firebase JWT

Default-deny OpenAPI (`src/gateway/openapi/policy.ts` +
`transformOpenApi`). Gateway in **europe-west1** (`cravfted-gateway`).
Nest IAM **on**; only service account `cravfted-gateway` has
`run.invoker`. Unsigned calls die at Gateway except public ops
(`/health`, `/ready`, docs, waitlist POST, public resume GET).

Gateway checks iss/aud/exp/signature. **Not** custom claims (`premium`).
Nest still does roles/waitlist/credits.

Alchemy models **ApisConfig** only. Parent API `cravfted-api` and the
Gateway (with `--enable-streaming` on **create**) are gcloud in
`src/gateway/gcloud.ts`. Printout `gatewayUrl` is `VITE_NEST_API_URL`.
`GATEWAY_*` on Nest must match `jwtAudience` `https://cravfted-nest`.
Do not reintroduce a `GCP.Function` proxy as the JWT front door.

**2026-12-03:** Nest IAM + invoker; parent API `cravfted-api`; first
config `cravfted-v1`; Gateway **ACTIVE**.

**2026-12-04:** hashed config attached. `GET /health` on
`https://cravfted-gateway-1039119674459.europe-west1.gateway.dev` is
**200** `{"status":"ok"}`. Nest `run.app` `/health` stays **403**.
Pinning `cravfted-v1` forever is what blew the earlier replace.

| Resource                | Alchemy id           | GCP                                        |
| ----------------------- | -------------------- | ------------------------------------------ |
| Gateway service account | `GatewayRuntime`     | `cravfted-gateway`                         |
| Nest invoker            | `GatewayInvokesNest` | `run.invoker` on `cravfted-nest`           |
| OpenAPI config          | `FirebaseApiConfig`  | `cravfted-v1-<hash>` on API `cravfted-api` |
| Gateway                 | gcloud               | `cravfted-gateway` in europe-west1         |

Smoke (landed): Gateway `/health` **200**. Nest `run.app` `/health`
**403**. Protected routes: Firebase ID token at the Gateway (not a
Google API key, not a curl of `run.app`).

### Why OpenAPI and Firebase are two pieces

They are not two ways to log in. They are **two layers on one hop**.
Mixing them is how we got a 401 that looked like Firebase and a 403
that looked like Nest being down.

```text
Browser
  Authorization: Bearer <Firebase ID token>
       │
       ▼
Google API Gateway   ← OpenAPI is this door
  • Which paths exist, public vs JWT
  • Firebase JWT: iss / aud / exp / signature
      iss = https://securetoken.google.com/mkulima-mdogo-92c1b
      aud = mkulima-mdogo-92c1b  (Firebase **project id**)
  • Does **not** check premium / waitlist / ban / admin
  • Then calls Nest with a **Google** identity token
      aud = https://cravfted-nest
      email = cravfted-gateway@cravfted.iam.gserviceaccount.com
      X-Apigateway-Api-Userinfo = validated Firebase claims
       │
       ▼
Cloud Run Nest       ← IAM + GATEWAY_* is this door
  • run.invoker only for that Gateway service account
  • GATEWAY_BACKEND_AUDIENCE + GATEWAY_SERVICE_ACCOUNT_EMAIL
  • Then roles / waitlist / credits in Postgres
```

**OpenAPI** (`policy.ts` + `transformOpenApi` + Nest Swagger JSON) is
the **Gateway contract**: default-deny, which methods skip Firebase
(`PUBLIC_OPERATIONS`: `/health`, `/ready`, docs, waitlist POST, public
resume GET), CORS `options`, SSE paths Nest does not put in Swagger,
backend address + `jwtAudience`. If the spec is wrong, ESP never
forwards. That is **401** or `Cannot convert to service config`.

**Firebase** is the **browser identity**. The web app gets a Firebase
ID token (`apps/web/src/services/auth/`). Gateway verifies **that**
JWT. Nest on the Gateway hop does **not** re-verify the Firebase JWT
as `Authorization` — that header is now Google’s token. Nest trusts
the Gateway service account, then reads userinfo. Local/dev skips
Gateway and Nest verifies Firebase itself.

`GATEWAY_*` on Nest is **not** “Nest calling Firebase.” It is “if this
request claims to be a Gateway hop, which Google identity to believe.”
Wrong email/`aud` → Nest rejects even a valid Firebase user.

Do **not** put a `GCP.Function` in front instead. That would verify
Firebase in our process and still need `run.invoker`; product is
Google API Gateway.

### Cut 2 — config replace (2026-12-04)

`pnpm alchemy deploy --yes` planned **replace** on `FirebaseApiConfig`
and died in apply (~8s) with:

```text
GCP.OperationFailed: config is in use in europe-west1: [cravfted-gateway]
```

Alchemy log: `Deleting previous resource before creating its replacement (deleteFirst)…`. Stack is `provider.delete` on
`GCP.ApiGateway.ApisConfig`. Nest image / spend-guard image still
pushed; Gateway and Nest stayed on the **old** config.

**Curl is two different doors.** Do not treat both 4xx as “auth is
broken” or “Nest is down”.

| Probe                         | Then (broken public spec)                             | Now (2026-12-04 hashed config)                               |
| ----------------------------- | ----------------------------------------------------- | ------------------------------------------------------------ |
| Gateway `…gateway.dev/health` | **401** JSON `unregistered callers` (dummy `api_key`) | **200** `{"status":"ok"}`. Public op, `security: []`.        |
| Nest `….run.app/health`       | **403** HTML Cloud Run IAM                            | Still **403**. Correct. Only `cravfted-gateway@` may invoke. |

Public `/health` needs `security: []` on the **attached** config, not
only in git. `cravfted-v1` kept the dummy `api_key` until the hashed
id attached (2026-12-04). Protected ops use `security: [{ firebase: [] }]` — Firebase JWT at Gateway, **not** a Google API key in the browser.

**Why deleteFirst.** Alchemy `ApisConfig` treats `openapiDocuments` as
immutable. Diff sets `action: "replace"` and `deleteFirst: true` when
the physical id is unchanged (`cravfted-v1`). GCP will not delete a
config a Gateway in `europe-west1` still serves. Create-new-then-delete
only happens when the **id** changes (`deleteFirst: false`). Even then
GC of the old id races the Gateway update unless the Gateway already
points at the new config.

**What not to do.** Do not `alchemy destroy`. Do not
`gcloud api-configs delete cravfted-v1` while
`gcloud api-gateway gateways describe cravfted-gateway --location=europe-west1`
still names that config. Do not bump a hand-written `cravfted-v2` and
expect Alchemy to attach it first — same-resource replace still
deletes the old generation inside `yield* ApisConfig`, before
`ensureStreamingGateway`.

**What we do.** `gatewayConfigIdFor` → `cravfted-v1-<8 hex>` of the
yaml. On Output eval (before Alchemy replace/GC): `ensureApiConfig`
(`gcloud api-configs create` if missing) then `ensureStreamingGateway`
(skip `gateways update` when already attached). Alchemy adopts the
hashed id; GC of `cravfted-v1` can succeed. Files:
`src/gateway/` (`firebase-gateway.ts`, `config.ts`, `config-id.ts`,
`gcloud.ts`, `streaming-gateway.ts`). Ownership: gcloud owns the Api and
Gateway; Alchemy owns each hashed config (`FirebaseApiConfig`) and deletes
the previous one. `alchemy destroy` leaves the Gateway and Api — run
`pnpm --filter @repo/gcp gateway:destroy` afterwards.

First hashed apply is **slow** (service-config minutes + Gateway
update). Later applies with the same spec are a describe + no-op
attach. Refresh `apps/infra/gcp/nest.openapi.json` with
`pnpm alchemy:gateway-spec` when Nest routes change.

### Cut 2 — converter and gcloud challenges

Google’s **service-config** step is the real gate. Alchemy `ApisConfig`
create fails with `Cannot convert to service config`. Fix the spec in
`transformOpenApi`, then retry. `use_rpc_security_policy … DELEGATED`
lines are **spam** (internal Google auth); ignore them until the `kind: ERROR` lines are gone.

| Symptom                                                   | Bad assumption                                           | Reality                                                                                                                                                                                                                                      |
| --------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `propertyNames` / `unevaluatedProperties` / `prefixItems` | Nest OpenAPI 3.1 is fine                                 | ESP is 3.0. `stripOpenApi31ForGateway` drops those keywords and forces `openapi: 3.0.3`.                                                                                                                                                     |
| `{id}` “declared path parameter … needs to be defined”    | Swagger path templates are enough                        | Every **operation** needs `in: path` params. `ensurePathParameters`.                                                                                                                                                                         |
| `options` / `/health` missing `operationId`               | CORS stub and Nest ops already have ids                  | **Every** operation, including injected CORS. Unique `cors{path}` ids.                                                                                                                                                                       |
| `body field path 'body' must be a non-repeated message`   | JSON array DTO (`OutboundEventBatchDto`) is a valid body | ESP maps the body to a protobuf **message**, not a repeated field. `opaqueJsonRequestBodies` sets request JSON schema to `{ type: object }`. Nest still validates the real array.                                                            |
| Trailing path `/api/` “unexpected end of input”           | Keep Nest’s slash                                        | Strip a trailing `/` except `/`.                                                                                                                                                                                                             |
| Dummy `api_key` on public **and** Firebase ops            | Converter requires a key; same as Firebase JWT           | `api_key` is Google’s **consumer project** key, not Firebase. Putting it on `/health` → **401**. Putting `{ firebase, api_key }` on product routes would AND a key the browser does not have. Public: `[]`. Protected: `[{ firebase: [] }]`. |
| Firebase `aud` vs Nest `GATEWAY_BACKEND_AUDIENCE`         | One audience string everywhere                           | Firebase JWT `aud` = project id `mkulima-mdogo-92c1b`. Nest hop `aud` = `https://cravfted-nest`. Mixing them fails one of the two doors.                                                                                                     |
| `config is in use in europe-west1: [cravfted-gateway]`    | Replace OpenAPI on the same `apiConfigId`                | Full write-up: **Cut 2 — config replace**. Immutable documents + same id → `deleteFirst`. Hash, gcloud attach first, then GC.                                                                                                                |
| `gateways.update` ABORTED + `create` ALREADY_EXISTS       | Catch-all: if update fails, create                       | Resource exists in **CREATING**. `waitUntilGatewayIdle`; update only when **ACTIVE**. `--enable-streaming` is **create-only**.                                                                                                               |
| GCS lease `Transport error` after ~7m Gateway wait        | Stack is corrupted                                       | Follow-on network. Gateway can already be **ACTIVE**. Retry deploy.                                                                                                                                                                          |
| `Decode error` GET `…/FirebaseApiConfig.json`             | Delete the Alchemy resource                              | State blob unreadable. Retry; if it stays bad, `alchemy state delete` **that id only**, then adopt/create. Do not destroy Nest.                                                                                                              |
| `PostgresUrl` no change after `versions add`              | Alchemy must update the secret                           | Secret **id** is unchanged. Cloud Run reads `latest` at **instance start**. Bounce Nest (new revision or scale 0→1). Host must not be localhost (Neon pooler is fine).                                                                       |
| Docker push timeout mid-Gateway-fail                      | Image is broken                                          | Follow-on / registry flake. Retry.                                                                                                                                                                                                           |

`pnpm alchemy:gateway-spec` (`openapi:export`) refreshes `apps/infra/gcp/nest.openapi.json` before a config replace.

## Cut 3 (landed 2026-12-03) — Event-log compaction, not a second HTTP Nest

Alchemy: `event-log-compactor.ts` + `weekly-compactor.ts`. Same Nest
image (`Images` / `api:latest`), **Job** with `command: ["node"]` and
`args: ["apps/nest/dist/jobs/event-log-compaction/main.js"]`. That job
schema is Postgres + compaction bounds only — do **not** copy Nest HTTP
env (`PORT`, `GATEWAY_*`, Firebase). Jobs have no `*.run.app` URL and
no HTTP probe.

| Resource                  | Alchemy id                  | GCP                                              |
| ------------------------- | --------------------------- | ------------------------------------------------ |
| Job service account       | `CompactorRuntime`          | `cravfted-compactor` (not NestRuntime)           |
| Secret accessor           | `CompactorReadsPostgresUrl` | same adopted `PostgresUrl`                       |
| Cloud Run Job             | `EventLogCompactor`         | `cravfted-event-log-compactor`                   |
| Scheduler service account | `WeeklyCompactorScheduler`  | `cravfted-compactor-scheduler`                   |
| Job invoker               | `SchedulerRunsCompactor`    | `roles/run.invoker` on the **job**               |
| Cloud Scheduler           | `WeeklyCompactor`           | `cravfted-weekly-compactor`, `0 3 * * 0` Etc/UTC |

Defaults: `taskCount: 1`, `maxRetries: 0`, `timeout: 300s`,
`POSTGRES_POOL_MAX=1`, `COMPACTION_DRY_RUN=true`, schedule **paused**.
Scheduler `attemptDeadline` is 60s (API call only). Unpause and turn
dry-run off only after a manual `gcloud run jobs execute` looks right.

### Job / Scheduler deploy quirks

- **Service vs Job.** `GCP.Run.Service` (`NestApi`) is HTTP. `GCP.Run.Job`
  is one-shot; Scheduler POSTs
  `https://run.googleapis.com/v2/${job.name}:run`. There is no
  `nestUrl`-style host for the job.
- **Do not reuse NestRuntime.** Compactor service account is
  `cravfted-compactor`. Scheduler service account is
  `cravfted-compactor-scheduler` and gets `roles/run.invoker` on the
  **job** only — not `secretAccessor`.
- **IAM members create even when service accounts are adopted.**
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

## Cut 4 (landed 2026-12-03) — Spend-guard / monthly budget

Circuit breaker: Cloud Billing budget → Pub/Sub topic → OIDC push →
internal Cloud Run `cravfted-spend-guard`. Process code is the Go,
stdlib-only service in `infra/gcp/spend-guard` (`go test ./...`; ~17MB
distroless image). The TypeScript `infra/gcp/runtime` stays only for the
Pulumi experiment. Image is `Images` / `spend-guard:latest`. Ingress `INTERNAL_ONLY`, audience
`https://cravfted-spend-guard`, **512Mi**, no `PORT` in the spec.

| Resource              | Alchemy id                     | GCP                                                        |
| --------------------- | ------------------------------ | ---------------------------------------------------------- |
| Guard service account | `SpendGuardRuntime`            | `cravfted-spend-guard`                                     |
| Push service account  | `BudgetAlertPush`              | `cravfted-budget-push` (OIDC only)                         |
| Custom role           | `SpendGuardCustomRole`         | bind `projects/cravfted/roles/cravftedSpendGuard`          |
| Topic                 | `BudgetAlerts`                 | `cravfted-budget-alerts`                                   |
| Publisher             | `BillingPublishesBudgetAlerts` | `billing-budget-alert@system.gserviceaccount.com`          |
| Budget                | gcloud, not Alchemy            | `BUDGET_ID` `966b454c-9ccb-4add-905d-bdd7974e5d6b`, $2 USD |
| Cloud Run             | `SpendGuard`                   | `cravfted-spend-guard`                                     |
| Invoker               | `PushInvokesSpendGuard`        | `run.invoker` for the push service account                 |
| Token mint            | `PubSubMintsPushToken`         | Pub/Sub agent `serviceAccountTokenCreator`                 |
| Subscription          | `SpendGuardPush`               | `cravfted-budget-spend-guard`                              |

Landed printout: `spendGuardUrl` is internal-only (Pub/Sub can POST;
public curl should not). `budgetId` /
`spendGuardSubscriptionId` as above. Compaction still paused/dry-run.

### How the budget circuit works

This is **not** a GCP hard cap. Billing publishes **estimates**, often
hours late, **at-least-once**, and **out of order**. Silence does not
mean spend is safe. A message below the threshold, a duplicate, or a
late “still over” never **turns things back on**.

| Step        | Who                                               | What happens                                                                                                                                                                                                                                                                         |
| ----------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. Meter    | Cloud Billing                                     | Project `cravfted` usage is attributed to billing account `01D028-3B28FF-914AF4`. Numbers are delayed/estimated.                                                                                                                                                                     |
| 2. Compare  | Budget `966b454c-…`                               | Calendar **month**, filter **this project**, amount **$2 USD** (whole project, not per service). Threshold **1.0** = 100% of **current** spend (not forecast).                                                                                                                       |
| 3. Publish  | `billing-budget-alert@system.gserviceaccount.com` | Writes schema **1.0** to topic `cravfted-budget-alerts` (`roles/pubsub.publisher`). Google may add this binding when the budget is connected; we also grant it in Alchemy.                                                                                                           |
| 4. Push     | Subscription `cravfted-budget-spend-guard`        | Ack deadline 120s, retain 7d, backoff 10s–600s. HTTPS POST to the spend-guard **Run URI** with an OIDC JWT: service account `cravfted-budget-push`, `aud` = `https://cravfted-spend-guard`. Pub/Sub agent needs `serviceAccountTokenCreator` on that service account.                |
| 5. Invoke   | Cloud Run IAM                                     | Only that push service account has `run.invoker`. Ingress is internal, so the hop is Google → Run, not the public internet.                                                                                                                                                          |
| 6. Auth     | `infra/gcp/spend-guard` `/` POST                  | Verify JWT email + audience. Wrong token → **401**. `GET /healthz` is unauthenticated for the probe.                                                                                                                                                                                 |
| 7. Decide   | `decodeBudgetNotification`                        | Envelope `subscription` must match. Attributes: `billingAccountId`, `budgetId`, `schemaVersion=1.0`. Payload: `costAmount`, `budgetAmount`, `currencyCode=USD`, `alertThresholdExceeded`. `shouldDisable` iff threshold **≥ 1**. Else **204** and stop. Bad JSON → logged + **204**. |
| 8a. Nest    | Guard service account                             | GET Cloud Run service `cravfted-nest`. If not already manual 0, PATCH `scaling.manualInstanceCount=0`, wait for the operation, re-GET. That stops Nest HTTP (API).                                                                                                                   |
| 8b. Cron    | Guard service account                             | GET Scheduler job `cravfted-weekly-compactor`. If not `PAUSED`, POST `:pause`, confirm. Compaction stops starting.                                                                                                                                                                   |
| 8c. Gateway | Guard service account                             | If `apigateway.googleapis.com` is enabled, **disable** the project consumer (no re-enable permission on the custom role). Public Gateway traffic dies. Gateway is live; a trip now turns this on. Next deploy must not re-enable it.                                                 |
| 9. Ack      | Runtime                                           | All three succeed → **204**. Any action fails → **503** so Pub/Sub redelivers.                                                                                                                                                                                                       |

**Does not stop:** Firebase Hosting / the public web app, Neon Postgres,
Artifact Registry, logging, GCS state, or the spend-guard service
itself. Those still bill. Frontend spend is often **outside** this
project-scoped $2.

**Recover (human only):** fix spend, `gcloud services enable apigateway.googleapis.com` if you use Gateway, deploy to scale Nest
back up, unpause Scheduler if you want cron. Do **not** grant the guard
enable/unpause. After Gateway exists, keep desired state from turning
it back on on the next deploy.

Health: internal `GET /healthz`. Logs:

```sh
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="cravfted-spend-guard"' \
  --project=cravfted --limit=30 \
  --format='value(timestamp,severity,textPayload,jsonPayload.message)'
```

## Images and budget

Push from the laptop **before** Alchemy when the Dockerfiles or app code
changed. Alchemy still builds/pushes so Cloud Run gets a digest; a warm
registry makes that second push a short layer check.

```sh
# Repo root. Nest, then spend-guard — one image at a time.
pnpm gcp:images:push
pnpm gcp:deploy

# Same two steps:
pnpm gcp:release
```

A `connection reset by peer` / timeout on
`europe-west3-docker.pkg.dev` is a dropped upload, not a stack bug. Most
layers may already exist; retry until `docker push` prints a digest.
Wired or no VPN helps; Docker MTU on a VPN often resets large PUTs.

```sh
# If gcp:images:push dies on Nest, finish that image only, then deploy:
docker push europe-west3-docker.pkg.dev/cravfted/nest/api:latest
pnpm gcp:deploy

# Spend-guard only:
docker push europe-west3-docker.pkg.dev/cravfted/nest/spend-guard:latest
```

`gcp:deploy` without a prior push still tries to upload both images in
Alchemy and can stall the state lock on a slow link.

Nest, the compactor job, and the spend guard run `name@sha256:…` from
`src/images/`, so every rebuild rolls a new revision. `NestApi` caps
`maxInstanceCount` at 2; the spend guard reacts hours after spend.

The Cloud Billing budget is not an Alchemy resource. After the first deploy
creates the topic, run `pnpm --filter @repo/gcp budget:setup` once and copy
the printed id into `BUDGET_ID` (`src/spend-guard/names.ts`).

## Still in Pulumi (`infra/experimental-gcp-pulumi`), not this Alchemy stack

Do not `pulumi up` the same names while this stack owns them.

| Pulumi piece                                              | Alchemy now         | Still missing / different                                                                                                                             |
| --------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nest HTTP `cravfted-nest`                                 | Cut 1 + 2           | IAM on; only Gateway service account. `run.app` curl is 403.                                                                                          |
| Registry `cravfted/`                                      | Registry `nest/`    | Different repo id; same region.                                                                                                                       |
| Firebase API Gateway `europe-west1` + OpenAPI + streaming | Cut 2               | Gateway **ACTIVE**; `/health` **200**. Web `VITE_NEST_API_URL` not pointed. Api + Gateway still **gcloud**. Hashed `apiConfigId`.                     |
| Compactor job + weekly schedule                           | Cut 3               | Still **paused** + `COMPACTION_DRY_RUN=true`. No email alert (`createCompactorFailedAlert`).                                                          |
| Spend-guard + budget + Pub/Sub                            | Cut 4               | Budget is **gcloud**, not an Alchemy resource. Custom **role** bound, not created (Alchemy has no `IAMCustomRole`). Memory **512Mi** vs Pulumi 256Mi. |
| `enableGoogleApis`                                        | Assumed already on  | No Service Usage resources in the stack.                                                                                                              |
| `cravfted:apiGatewayEnabled=false` after trip             | n/a                 | When Gateway lands, need a flag so the next deploy does not re-enable it.                                                                             |
| Dual stack                                                | This stack is owner | Leave Pulumi `dev` alone for these names.                                                                                                             |

Next: bounce Nest so `/ready` picks up secret version 2 (migrate from
the laptop first), set `VITE_NEST_API_URL` to the Gateway hostname, then
unpause compaction after a dry-run execute.
