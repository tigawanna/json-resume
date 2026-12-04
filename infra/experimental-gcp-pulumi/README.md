# GCP Pulumi experiment (`@repo/experimental-gcp-pulumi`)

> **Experiment — not production.** Do not `pulumi up` against live GCP unless
> the user explicitly authorizes it. Production Cloud Run / API Gateway lives
> in [`infra/gcp`](../gcp/README.md) (Alchemy). Spend-guard image context
> is still [`infra/gcp/runtime`](../gcp/runtime).

Pulumi TypeScript for a Firebase/API Gateway/Cloud Run topology. Implemented
and tested with Pulumi runtime mocks. This stack is a parallel experiment;
the Alchemy package is the production app.

> **Firebase cutover is implemented but not production-ready.** API Gateway
> validates Firebase ID tokens, and Nest verifies Google backend identity before
> trusting forwarded claims. Revocation policy, real staging proof, and final
> production inputs remain pending. Gateway validation is not a replacement for
> Nest authorization.

## Mental model

This package is GCP **runtime** for the API and ops jobs. The browser app is
Firebase Hosting, not Cloud Run.

| When you think of…               | Look here                              | Live GCP name                                                                      |
| -------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------- |
| Nest / main backend              | `lib/cloud-run/nest-api.ts`            | Cloud Run service `cravfted-nest`                                                  |
| Event-log **compactor**          | `lib/cloud-run/event-log-compactor.ts` | Cloud Run **Job** `cravfted-event-log-compactor` (same Nest image, job entrypoint) |
| Weekly compaction cron           | `lib/scheduler/weekly-compactor.ts`    | Scheduler `cravfted-weekly-compactor`                                              |
| Public API URL browsers call     | `lib/api-gateway/`                     | Gateway `cravfted-gateway` (Firebase JWT → Nest)                                   |
| Budget kill switch               | `lib/spend-guard/` + `runtime/`        | Cloud Run `cravfted-spend-guard`                                                   |
| Identities (who can invoke whom) | `lib/iam/accounts.ts`                  | `cravfted-nest`, `cravfted-compactor`, `cravfted-gateway`, …                       |

`bin/app.ts` is only stack **outputs**. `lib/program/index.ts` is the wiring
order. `cravfted:nestImage` is used twice: HTTP Nest **and** the compactor job.

**Regions (Neon is AWS Frankfurt `eu-central-1`):** Nest, the event-log
compactor, Scheduler, Artifact Registry, and the spend guard default to
`europe-west3`. API Gateway is **not** available in Frankfurt, so
`gcp:gatewayRegion` defaults to `europe-west1` (Belgium). The Floci emulator
script still uses `us-central1`.

## Managed resources

- Required Google Cloud APIs, Artifact Registry, and separate runtime identities
  for Nest, compaction, Scheduler, Gateway, Pub/Sub push, and the spend guard.
- IAM-private Cloud Run v2 Nest service (`min=0`, bounded instances/concurrency/pool).
  Its custom audience matches the Gateway backend `jwtAudience`. Only the Gateway
  service account receives `roles/run.invoker`. Network ingress
  is `all` because API Gateway cannot reach internal-only Cloud Run; direct
  `run.app` requests still require the Gateway identity.
- The frontend is external to this package. It is not built with
  `apps/web/Dockerfile`, deployed to Cloud Run, or granted a GCP identity.
- API Gateway with Firebase issuer/JWKS/audience checks, backend IAM, explicit
  method-level public operations, and CORS preflight forwarding.
- Cloud Run Job for weekly event-log compaction: one task, no retries, dry-run by
  default. Cloud Scheduler starts paused.
- Project-scoped monthly budget, Pub/Sub topic/authenticated push subscription,
  and a private Cloud Run spend-guard service with a custom least-privilege role.
- Secret Manager IAM bindings for existing secrets; secret values are never
  placed in Pulumi config or state.

Postgres, the frontend deployment, Firebase project/providers, DNS, certificates,
and secret values remain external prerequisites. The Gateway custom domain is not
managed here; `cravfted:frontendUrl` is used only for Nest CORS/trusted origins.

## Layout

| Path                                   | Responsibility                                                     |
| -------------------------------------- | ------------------------------------------------------------------ |
| `bin/app.ts`                           | Pulumi outputs: Gateway URL, Nest service, compactor job, schedule |
| `lib/program/`                         | Wires the pieces below in dependency order                         |
| `lib/config/`                          | Validated `gcp:*` stack configuration                              |
| `lib/platform/`                        | Provider + Google API enablement                                   |
| `lib/iam/`                             | One service account per runtime role                               |
| `lib/secrets/`                         | Secret Manager accessor IAM (values stay out of Pulumi)            |
| `lib/cloud-run/nest-api.ts`            | Nest HTTP Cloud Run                                                |
| `lib/cloud-run/event-log-compactor.ts` | Compactor Cloud Run Job                                            |
| `lib/scheduler/weekly-compactor.ts`    | Sunday cron that starts the job                                    |
| `lib/api-gateway/`                     | Nest OpenAPI → Firebase Gateway                                    |
| `lib/budget/`, `lib/spend-guard/`      | Budget Pub/Sub → spend-guard shutdown                              |
| `runtime/`                             | Spend-guard container (not Nest)                                   |
| `test/`                                | Pulumi mocks, OpenAPI policy, guard tests                          |

## Prerequisites

- Node 22.22.1+, pnpm 10.27.0, and GCP ADC with permission to manage the target
  project, service accounts, IAM, Gateway, Scheduler, Pub/Sub, and budget, plus
  `iam.serviceAccounts.actAs` on the runtime identities. The Pulumi CLI is a
  dev dependency; `pnpm gcp:pulumi ...` downloads it on first
  use. No separate GCP Docker image is needed.
- The `pnpm gcp:pulumi` script uses a local Pulumi backend and reads its passphrase
  from `~/.pulumi/ajr-passphrase`. Keep that file private and backed up; it is not
  in the repo.
- A billing account linked to the project and permission to create budgets and
  grant the Cloud Billing service agent Pub/Sub Publisher on the budget topic.
- Firebase Authentication configured in `cravfted:firebaseProjectId`.
- Reachable Postgres and committed migrations applied from the control plane.
- An existing Secret Manager secret for Postgres. Configure both names or neither
  for the optional GitHub and Observe pairs.
- Immutable Nest/guard image digests in Artifact Registry.

The CLI, local backend, and `dev` stack are initialized. ADC is available, but
the stack config still contains placeholders, so no real preview has been run.

## Configuration and OpenAPI

```bash
cp infra/experimental-gcp-pulumi/Pulumi.dev.yaml.example infra/experimental-gcp-pulumi/Pulumi.dev.yaml
pnpm gcp:pulumi stack init dev
# Edit infra/experimental-gcp-pulumi/Pulumi.dev.yaml; never put secret values in it.
```

`pnpm gcp:pulumi ...` works from the repo root or `infra/experimental-gcp-pulumi`. From inside
`infra/experimental-gcp-pulumi`, `pnpm preview --stack dev` also carries the passphrase automatically.

### Floci emulator profile

The local smoke topology keeps the external identities separate:

- Firebase Auth project: `mkulima-mdogo-92c1b` (official Auth Emulator on `:9099`).
- GCP resource project in Floci: `cravfted`.
- Postgres: a local database reached from the Cloud Run container through a host
  TCP proxy. Floci injects `host.docker.internal` into workload containers.

Start the emulators and build the image:

```bash
floci gcp start --pull always
firebase emulators:start --only auth --project mkulima-mdogo-92c1b
docker build -f apps/nest/Dockerfile -t cravfted-nest:local .
```

Seed Floci Secret Manager with the local `POSTGRES_URL`, then deploy only Nest
through Floci's Cloud Run v2 REST API:

```bash
pnpm --filter @repo/experimental-gcp-pulumi emulator:deploy:nest
```

The script reads the local Postgres secret, uses literal container env values
because Floci Cloud Run does not support `env.valueSource`, and defaults to
service `projects/cravfted/locations/us-central1/services/cravfted-nest-emulator`.
Override `FLOCI_GCP_PROJECT`, `FLOCI_NEST_SERVICE_ID`, `FLOCI_FRONTEND_URL`,
`FLOCI_FIREBASE_AUTH_EMULATOR_HOST`, or `FLOCI_NEST_IMAGE` when needed. Floci
does not expose the Cloud Run custom-audience field; the local path uses direct
Firebase bearer auth. Pulumi mock tests assert the fixed audience, and staging
must verify Cloud Run accepts it with the Gateway service-account token.

For browser smoke testing, run web with:

```ini
VITE_NEST_API_URL=http://localhost:4588/run/v2/projects/cravfted/locations/us-central1/services/cravfted-nest-emulator
VITE_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
VITE_FIREBASE_PROJECT_ID=mkulima-mdogo-92c1b
VITE_CREDITS_ENABLED=true
```

`pnpm gcp:pulumi preview --stack emulator --non-interactive` remains useful for
infrastructure planning. The current Pulumi Google provider still calls live
IAM/Service Usage endpoints for some resources, and Floci rejects secret env
references, so the Nest-only REST script is the reliable runtime smoke path.
Use the real `dev` stack for a full-fidelity cloud plan.

`pnpm --filter nest build` (and `openapi:export`) boots Nest in `NODE_ENV=test`
and writes `infra/gcp/nest.openapi.json` from the same Swagger document as
`/api/docs-json`. Docker image builds set `SKIP_OPENAPI_EXPORT=1` so they do not
need Postgres. `pnpm --filter @repo/experimental-gcp-pulumi preview` / `up` run that export first.

```bash
pnpm --filter nest openapi:export
# cravfted:apiSpecPath: ./nest.openapi.json
# cravfted:nestOpenApiPathPrefix: /api
```

`lib/api-gateway/openapi.ts` prefixes Nest paths, adds health/docs/preflight
and the Nest AI SSE POSTs (those controllers are `@ApiExcludeController`, so
they are injected here), emits Firebase security, and routes every operation
through the private IAM-authenticated Nest backend. Do not open `run.app` to
`allUsers` for chat. The browser keeps `VITE_NEST_API_URL` = Gateway hostname.

Review `lib/api-gateway/policy.ts` whenever public endpoints change. Public policy
is method-specific: `GET /api/public-resumes/{id}` is anonymous, while `PATCH` on
the same path still requires Firebase. CORS preflight is forwarded to Nest, which
reflects the configured trusted origin and requested headers.

Backend authentication replaces `Authorization` with a Google identity token and
sends the validated Firebase claims in `X-Apigateway-Api-Userinfo` as base64url
JSON. Nest verifies the Google token against `GATEWAY_BACKEND_AUDIENCE` and
`GATEWAY_SERVICE_ACCOUNT_EMAIL` before parsing that user-info payload. Direct
local requests instead send the Firebase ID token in `Authorization`. Public Nest
routes ignore forwarded identity and accept only direct Firebase bearer auth.
Direct `run.app` access is blocked by IAM, not by trusting header names.

## Gateway auth, premium, and rate limits

The generated OpenAPI is default-deny: every operation requires Firebase unless
`PUBLIC_OPERATIONS` explicitly exempts that method. API Gateway validates the
Firebase signature, issuer, audience, and expiry. It does **not** evaluate custom
claims such as `entitlements: ["premium"]`; Nest verifies the gateway identity,
maps the Firebase subject, and enforces premium, waitlist, ban, and admin policy
before doing costly work.

For an aggressive premium limit such as five requests per hour, use Nest's
shared Postgres throttler on the expensive premium handlers, for example
`@Throttle({ default: { limit: 5, ttl: 3_600_000 } })`. Its tracker is the mapped
user ID, so the limit survives multiple Cloud Run instances. Keep anonymous
abuse limits separate and less brittle than a shared per-IP hourly quota.

Do not use API Gateway quota as a per-user limiter. Endpoints quota is tracked
per consumer Google Cloud project/API key, not per Firebase UID, and a privileged
browser API key is not an acceptable workaround. Cloud Armor can add coarse
per-IP throttling through the preview Gateway load-balancer integration, but it
is approximate, can affect users behind NAT, and does not replace Nest limits.

As of 2026-11-30, API Gateway lists the first 2 million calls per month per
billing account as free, then $3 per million through 1 billion. Network egress
is separate.

Nest AI (`POST /api/ai/dashboard-assistant`,
`POST /api/ai/event-sourced-resume-tailor`) is on the Gateway spec with Firebase.
SSE needs the gateway created with `--enable-streaming` (preview, immutable).
Pulumi cannot set that flag. After `pulumi up`, you recreate **only the
Gateway** with gcloud (same API + API config). Nest and IAM stay as Pulumi left
them. Streaming gateways cannot use a custom domain in this preview.

```bash
PROJECT=$(pulumi config get gcp:project --cwd infra/experimental-gcp-pulumi --stack dev)
REGION=$(pulumi config get gcp:gatewayRegion --cwd infra/experimental-gcp-pulumi --stack dev)
# europe-west1 unless you overrode it

gcloud config set project "$PROJECT"

# Confirm the Pulumi gateway exists and is not streaming yet
gcloud api-gateway gateways describe cravfted-gateway --location="$REGION" \
  --format='yaml(defaultHostname,apiConfig,effectiveStreamingMode)'

CONFIG=$(gcloud api-gateway gateways describe cravfted-gateway --location="$REGION" \
  --format='value(apiConfig)')
# looks like: projects/PROJECT/locations/global/apis/cravfted-api/configs/cravfted-v1-XXXX

# ~1 minute of API downtime
gcloud api-gateway gateways delete cravfted-gateway --location="$REGION" --quiet

gcloud api-gateway gateways create cravfted-gateway \
  --location="$REGION" \
  --api=cravfted-api \
  --api-config="$CONFIG" \
  --display-name="CraVfted Gateway" \
  --enable-streaming

gcloud api-gateway gateways describe cravfted-gateway --location="$REGION" \
  --format='yaml(defaultHostname,effectiveStreamingMode)'
# effectiveStreamingMode must be EFFECTIVE_STREAMING_MODE_ENABLED
```

Copy the **new** `defaultHostname` into `VITE_NEST_API_URL` (streaming hostnames
look like `cravfted-gateway-PROJECTNUMBER.europe-west1.gateway.dev`, not the
old hash form). Then:

```bash
pnpm gcp:pulumi refresh --stack dev --non-interactive --yes
```

Do not `pulumi destroy` the gateway resource first. Same `gatewayId` so Pulumi
still owns it; it just will not know about streaming. If a later `pulumi up`
**replaces** the Gateway, run the gcloud create again.

Cloud Run timeout and Gateway `deadline` are both `gcp:nestTimeoutSeconds`
(default 300).

## Images and first apply

Build/push Nest using
[`docs/deployment.md`](../../docs/deployment.md).
The frontend uses its separate non-Docker deployment. Build the guard with its
runtime directory as context:

```bash
docker build -f infra/gcp/runtime/Dockerfile \
  -t "$REGION-docker.pkg.dev/$PROJECT_ID/cravfted/spend-guard:$TAG" infra/gcp/runtime
```

Artifact Registry must contain the images before the first full apply. If the
`cravfted` repository does not exist, bootstrap it once and adopt it into Pulumi:

```bash
gcloud services enable artifactregistry.googleapis.com --project "$PROJECT_ID"
gcloud artifacts repositories create cravfted --repository-format=docker \
  --location "$REGION" --project "$PROJECT_ID"
pnpm gcp:pulumi import \
  gcp:artifactregistry/repository:Repository images \
  "projects/$PROJECT_ID/locations/$REGION/repositories/cravfted" --stack dev
```

After images and secrets exist:

```bash
pnpm gcp:pulumi preview --stack dev --non-interactive
# Explicit approval required:
pnpm gcp:pulumi up --stack dev --non-interactive --yes
```

Keep `cravfted:schedulerPaused=true` and `cravfted:compactionDryRun=true` until a manual
dry-run and failure alerts are understood. Point `cravfted:serverUrl` at the Gateway
custom domain only after DNS/certificate setup; stack output `gatewayUrl` is the
default managed hostname.

## Spend guard behavior

Budget data is delayed, estimated, at-least-once, and possibly out of order. The
guard is therefore a **circuit breaker, not a hard cap**. A qualifying expected
budget notification:

1. Verifies the Pub/Sub OIDC token, subscription, billing account, budget ID,
   schema, currency, and threshold.
2. Reads Nest state and sets `scaling.manualInstanceCount=0` only when needed,
   then polls and verifies the Cloud Run operation.
3. Reads Scheduler state, calls `:pause` only when needed, and verifies `PAUSED`.
4. Disables the project consumer API `apigateway.googleapis.com` (no re-enable).
   Public Gateway traffic stops; you decide whether it comes back.
5. Returns success only after Nest, Scheduler, and Gateway are down; failures
   return 503 so Pub/Sub redelivers. Lower or duplicate messages never re-enable
   anything.

It does not stop the external frontend, Postgres, storage, logging, or the
guard itself. Those costs remain, and external frontend costs are outside this
project-scoped budget. Monitor notification delivery separately; no alert does
not mean spending is safe.

To recover, resolve the spend issue, then **explicitly** re-enable
`apigateway.googleapis.com` (Console or `gcloud services enable`) and run
`pulumi up` (set `cravfted:schedulerPaused=false` if you want the weekly job back).
The guard has no enable/resume permission. Set `cravfted:apiGatewayEnabled=false`
before the next `pulumi up` so desired state does not turn Gateway back on.

## Local validation

```bash
pnpm --filter @repo/experimental-gcp-pulumi check-types
pnpm --filter @repo/experimental-gcp-pulumi test
pnpm --filter @repo/gcp-runtime check-types
pnpm --filter @repo/gcp-runtime build
pnpm lint
pnpm check-types
pnpm build
pnpm exec vp fmt <touched-files> --check
```

Tests cover IAM-private Nest and the absence of frontend resources, Gateway
method policy and backend auth, paused dry-run compaction, budget/Pub/Sub wiring,
least-privilege guard permissions, OIDC verification, duplicate/out-of-order
messages, and partial shutdown failure.

## Shortcomings (known)

These are real limits of this stack, not missing comments:

- **Never applied to a real project.** Mocks pass; staging `pulumi up` has not
  been run. Floci does not implement Gateway, secret env refs, or Cloud Run
  custom audiences, so emulator smoke is Nest-only.
- **Gateway OpenAPI is generated at Nest build / `openapi:export`.** AI SSE
  paths are injected (not in Swagger). Streaming mode is a Gateway create-time
  preview flag; custom domains are unsupported while that flag is on.
- **Gateway checks Firebase JWT only.** Premium, waitlist, bans, and admin stay
  in Nest. Quota on Gateway is per GCP consumer, not per Firebase UID.
- **Nest ingress is `ALL`.** API Gateway cannot call internal-only Cloud Run.
  Privacy is IAM (`run.invoker` = Gateway SA), not a private network.
- **No VPC / Cloud SQL connector.** Postgres must be reachable from Cloud Run
  (public IP or your own Private Service Connect). This package does not create
  the database.
- **Spend guard is a delayed circuit breaker**, not a cap. Billing data is late
  and at-least-once. It scales Nest to zero, pauses the weekly job, and disables
  `apigateway.googleapis.com`. It cannot stop Hosting, Postgres, logging, or
  itself. The guard cannot re-enable Gateway. Set `cravfted:apiGatewayEnabled=false`
  so a later apply does not enable the API again.
- **Scheduler “success” is `:run` accepted**, not “squash finished.” Job retries
  stay 0. Set `gcp:compactionAlertEmail` for a failed-execution alert.
- **`minInstanceCount: 0`** means cold starts on the Nest API. Event-log-only
  mode is required so projection pollers do not fight scale-to-zero.
