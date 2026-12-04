> **ARCHIVED — DO NOT USE FOR CURRENT WORK.** Superseded by
> [`docs/firebase.md`](../firebase.md) and [`docs/deployment.md`](../deployment.md).
> Kept only for provenance. Do not follow this file for architecture, env vars, or deploy steps.

# Cloud Run staging

Status (2026-11-30): Firebase/gateway auth and the mock-tested `infra/gcp` topology
are implemented. No GCP deployment, scheduled job, or production migration has run;
production is unauthorized. The `dev` stack still needs real digests, URLs, billing
account, secrets, and staging proof. Do not run `pulumi up` or enable schedules
without approval; Floci is only the local smoke path.

Docker builds deployable artifacts; routine development/tests use native Postgres
and PGBoxDB. See [the root README](../../README.md#local-databases--read-this-before-running-tests).

## Target topology

```text
Browser → Firebase Auth → API Gateway → Cloud Run/NestJS → Postgres
                            JWT check     Google IAM + claim guards
Cloud Scheduler → Cloud Run Job (weekly event-log compaction; starts paused)
```

The frontend deploys separately without Docker/Cloud Run; its origin is
`FRONTEND_URL`. Only the gateway SA may invoke Nest; never bind `allUsers`.
Gateway replaces `Authorization` with a Google identity token and sends validated
Firebase claims as base64url `X-Apigateway-Api-Userinfo`. Nest verifies
`GATEWAY_BACKEND_AUDIENCE` and `GATEWAY_SERVICE_ACCOUNT_EMAIL` before parsing it.
Direct/local requests send a Firebase ID token in `Authorization`.

Gateway checks Firebase signature/issuer/audience/expiry, not custom claims. Nest
enforces entitlements, bans, and admin policy; a free token can still start Nest.

## Required inputs before staging

- GCP project/region/domain/ADC and separate runtime, gateway, scheduler, and
  compaction accounts.
- Firebase config/providers/domains/GitHub callback and real staging URLs.
- Reachable Postgres, verified backup, and approved migration window.
- Immutable Nest/spend-guard digests, Secret Manager values, billing account, and
  exported Nest OpenAPI with explicit public-route review.

## Local smoke path

Follow the [Floci profile](../../infra/experimental-gcp-pulumi/README.md#floci-emulator-profile) to
start Firebase/Floci, build Nest, seed Postgres, and deploy through Cloud Run REST:

```bash
pnpm --filter @repo/experimental-gcp-pulumi emulator:deploy:nest
```

This tests direct Firebase bearer requests locally, not real Gateway/staging.

## Build and publish backend images

Run from the repo root; Pulumi must reference immutable digests, not mutable tags.

```bash
export PROJECT_ID="your-gcp-project"
export REGION="us-central1"
export REPO="ajr"
export TAG="$(git rev-parse --short HEAD)"

gcloud auth configure-docker "$REGION-docker.pkg.dev"
docker build -f apps/nest/Dockerfile \
  -t "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/nest:$TAG" .
docker push "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/nest:$TAG"
```

Record the pushed digest for `gcp:nestImage`. Build the spend guard with its
runtime-only context per `infra/gcp/README.md` and record `gcp:spendGuardImage`.
Never expose Admin credentials, service-account JSON, DB URLs, or OAuth secrets
through frontend env. Exclude `infra/gcp`, Pulumi state, and local env from Nest.

## Postgres and migrations

Apply committed Drizzle migrations from the control plane with Node 22.22.1+ and
the repository installed; the runtime image lacks the migration toolchain:

```bash
POSTGRES_URL="$POSTGRES_URL" pnpm --dir apps/nest db:migrate:postgres
```

Verify a backup and rehearse with lock/statement timeouts. Treat `0003` as a
projector cutover: stop old instances or use a maintenance window before the SQL
harvester. Migrations are forward-only; rollback across `0002`/`0003` may require
a compatible snapshot.

## Secrets, environment, and IAM

Store `POSTGRES_URL` and optional GitHub/Observe pairs in Secret Manager via
files/stdin with least-privilege access. Better Auth secrets are gone; Nest derives
trusted origins from `FRONTEND_URL` and `SERVER_URL`. Cloud Run uses ADC for
Firebase Admin, never a service-account JSON key. There is no provider switch;
`FIREBASE_AUTH_EMULATOR_HOST` is local-only and unset in production.

| Runtime             | Values                                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Required production | `FIREBASE_PROJECT_ID`, `GATEWAY_BACKEND_AUDIENCE`, `GATEWAY_SERVICE_ACCOUNT_EMAIL`, `POSTGRES_URL`, `SERVER_URL`, `FRONTEND_URL` |
| Service settings    | `NODE_ENV=production`, `PORT=8080`, `POSTGRES_POOL_MAX=2`, `SYNC_PROJECTION_ENABLED=false`                                       |
| Gateway audience    | Fixed backend `jwtAudience`; default `https://ajr-nest`; must match `GATEWAY_BACKEND_AUDIENCE`                                   |
| Local only          | `FIREBASE_AUTH_EMULATOR_HOST`; test/dev bypass values                                                                            |

`GATEWAY_SERVICE_ACCOUNT_EMAIL` is an email, not a credential. Keep
`CREDITS_ENABLED` unset in event-log-only mode and never set
`HOSTED_AI_ALLOW_ANONYMOUS`; see
[event-log-only deployment](../event-log-only-deployment.md).

## Pulumi deployment

`infra/gcp` owns this topology; follow [its README](../../infra/experimental-gcp-pulumi/README.md) for
configuration, image bootstrap, and recovery. Do not use ad hoc
`gcloud run deploy`. Replace every `dev` placeholder with real digests, URLs,
billing account, Firebase project, and secret names before previewing. Export Nest
OpenAPI and review Gateway policy:

```bash
curl -fsS "$NEST_OPENAPI_URL/api/docs-json" > infra/gcp/gateway.openapi.yaml
pnpm gcp:pulumi preview --stack dev --non-interactive
# Explicit approval required:
pnpm gcp:pulumi up --stack dev --non-interactive
```

Set `gcp:nestOpenApiPathPrefix: /api` and review method-specific policy in
`infra/experimental-gcp-pulumi/lib/api-gateway/policy.ts` whenever routes change. Better Auth,
test-user, hosted AI, and agentic routes are absent; AI/agentic need explicit
Gateway/SSE support.

Required Cloud Run settings: Nest digest, port 8080, runtime SA, `min=0`, max 3,
concurrency 20, 1 vCPU/512 MiB, pool cap 2, `/health` probes, `/ready` readiness,
and >8-second shutdown grace. Only the gateway SA gets `run.invoker`; keep ingress
`all` because Gateway cannot reach internal-only Cloud Run, so IAM blocks direct
`run.app`.

Required Gateway settings:

- Nest OpenAPI routes with Firebase issuer/JWKS/audience, method security, and
  public health/ready, résumé read, waitlist, docs, and preflight exceptions.
- Backend IAM/fixed `jwtAudience`; register the same value as a Cloud Run custom
  audience. Strip forged identity headers and lock direct `run.app`. Nest requires
  the expected Google backend identity.
- Exact-origin CORS for `Authorization`, `Content-Type`, `X-Run-Id`, and later
  `X-Firebase-AppCheck`; verify preflight/future SSE.
- Size/timeout/log limits. Quotas are not per Firebase UID; never embed a
  privileged browser API key.

## Compaction job

Reuse the Nest image and override the command:

- `node apps/nest/dist/jobs/event-log-compaction/main.js`
- One task, parallelism 1, zero retries, 300-second timeout, 1 vCPU, 512 MiB.
- `POSTGRES_POOL_MAX=1`, bounded retention, and `COMPACTION_DRY_RUN=true` first.
- Separate compaction SA with only the Postgres secret access.
- Scheduler OAuth SA gets `run.invoker` only on this job.
- Weekly schedule starts paused; enable only after dry-run and failure alerts.

See [`docs/nestjs/event-log-compaction.md`](event-log-compaction.md).

## Post-deploy verification gates

Use the gateway URL, not the direct Cloud Run URL.

1. `/health` is OK and `/ready` is 200; never route a 503 revision. Direct
   `run.app` must be denied.
2. Missing/malformed/expired/wrong-project Firebase tokens fail before Cloud Run;
   forged/incomplete gateway identity headers fail in Nest.
3. Free tokens may reach Nest but fail premium checks before costly work. Verify
   fresh sign-up/sign-in, résumé edit, sync, public résumé, waitlist, credits, and
   exact-origin CORS/preflight.
4. In event-log-only mode, confirm no projected `resume`, unavailable legacy
   import/external agentic routes, and hidden projection actions.
5. Test AI/agentic separately until Gateway support exists. Prove claims,
   disable/unban, revocation/expiry, and outbox recovery before production.

## Secret rotation

Add a new Secret Manager version, update through Pulumi so Cloud Run resolves it,
and verify `/ready`. Rotate both members of optional pairs together. ADC-based
Firebase Admin needs no key-file rotation. Never print secret values.

## Rollback and recovery

- No Better Auth/provider rollback exists. Use a compatible Firebase-only image
  or forward fix; redeploy the external frontend separately for origin/config changes.
- Roll back Gateway only with matching backend auth, audience, and header policy.
- Never run old code against incompatible migrations; restore a compatible DB
  snapshot and replay/reconcile outbox state.
- Pause Scheduler before destructive maintenance; compaction is not image-only
  rollback-safe after deletion.

## Cost, observability, and origins

- Start with `min=0`, max 3 Nest instances, concurrency 20, and DB pool cap 2.
- Budget alerts are not hard caps. The delayed spend guard scales Nest to zero and
  pauses compaction, but cannot stop frontend, Postgres, storage, Gateway, or logs.
- Monitor Gateway 401/403/429, cold starts, DB connections, notifications, outbox
  backlog, and compaction failures.
- Cloud Armor needs preview Gateway load balancing and is not a hard abuse boundary.
- `VITE_NEST_API_URL` is the Nest/Gateway origin; `FRONTEND_URL` is the web origin.
  Firebase domains/GitHub callback and CORS must match deployed origins. There are
  no auth cookies.
