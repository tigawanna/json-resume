# Cloud Run staging

Status: target runbook for Firebase Auth + API Gateway + Cloud Run on
`feat/firebase-auth-gcp`. Docker build, migration, smoke-test, and rollback steps
are valid now. `apps/gcp` implements the Pulumi topology, but Firebase deployment
remains blocked on the Nest bearer verifier and identity/claim guards. Do not
deploy or run scheduled jobs without explicit approval.

Docker is the final artifact gate only. Routine development and tests use native
Postgres and PGBoxDB; see [the root README](../../README.md#local-databases--read-this-before-running-tests).

## Target topology

```text
Browser → Firebase Auth → API Gateway → Cloud Run/NestJS → Postgres
                           JWT check       IAM + verifier
Cloud Scheduler → Cloud Run Job (weekly event-log compaction)
```

The frontend is deployed separately and does not use `apps/web/Dockerfile` or
Cloud Run. Its origin is supplied to Nest as `FRONTEND_URL` for CORS.

Only the gateway SA may invoke Nest; remove `allUsers`. Gateway backend auth
replaces `Authorization` with a Google identity token and forwards the client
token as `X-Forwarded-Authorization` (`Authorization` locally). Never trust
client identity headers. Gateway validates Firebase signature/issuer/audience/
expiry, not custom claims; Nest enforces entitlement/ban policy. A valid free
token can still start Nest.

## Required inputs

- GCP project/region/domain/ADC plus Firebase config/providers/domains/GitHub callback.
- Reachable Postgres URL, verified backup, and approved migration window.
- Secret Manager and separate runtime/gateway/scheduler/job accounts.

## Build and publish backend images

Run from the repo root and use an immutable tag/digest. The frontend is deployed
separately without `apps/web/Dockerfile`.

```bash
export PROJECT_ID="your-gcp-project"
export REGION="us-central1"
export REPO="ajr"
export TAG="$(git rev-parse --short HEAD)"
export NEST_ORIGIN="https://api-staging.example.com"
export WEB_ORIGIN="https://staging.example.com"

gcloud auth configure-docker "$REGION-docker.pkg.dev"
docker build -f apps/nest/Dockerfile \
  -t "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/nest:$TAG" .
docker push "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/nest:$TAG"
```

Firebase web config is public. Never pass Admin credentials, service-account
JSON, database URLs, or OAuth client secrets as frontend environment values.
Exclude `apps/gcp`, Pulumi state, and local env files from the Nest image context.
The spend-guard image has its own runtime-only build context; see
[`apps/gcp/README.md`](../../apps/gcp/README.md).

## Postgres and migrations

Apply committed Drizzle migrations from CI/control plane with Node 22.22.1+ and
the repository installed. The runtime image intentionally lacks the migration
toolchain.

```bash
POSTGRES_URL="$POSTGRES_URL" pnpm --dir apps/nest db:migrate:postgres
```

Take and verify a backup first. Rehearse on production-like data and set lock/statement
timeouts. Treat `0003` as a projector cutover: stop old Nest instances or use a
maintenance window before enabling the SQL harvester. Migrations are forward-only;
an image rollback across `0002`/`0003` may require restoring a compatible snapshot.

## Secrets, environment, and IAM

Store `POSTGRES_URL`, transitional `BETTER_AUTH_SECRET`, GitHub OAuth pair, and
Observe pair in Secret Manager via files/stdin; grant only required secret access.

Cloud Run uses ADC for Firebase Admin; do not mount a service-account JSON key.
The env schema accepts `AUTH_PROVIDER` and `FIREBASE_PROJECT_ID`, but Nest still
mounts Better Auth until the bearer adapter lands. Keep `AUTH_PROVIDER` and
`VITE_AUTH_PROVIDER` aligned during canary, never silently fall back, and do not
cut over while the server adapter is missing.

| Runtime                  | Values                                                                                                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nest                     | `NODE_ENV=production`, `PORT=8080`, `SERVER_URL=$NEST_ORIGIN`, `FRONTEND_URL=$WEB_ORIGIN`, `BETTER_AUTH_TRUSTED_ORIGINS`, `POSTGRES_POOL_MAX=2`, `SYNC_PROJECTION_ENABLED=false` |
| Firebase                 | `FIREBASE_PROJECT_ID`; optional Auth Emulator host for local only                                                                                                                |
| Transitional Better Auth | `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, trusted origins, optional GitHub pair                                                                                                   |

Keep `CREDITS_ENABLED` unset in event-log-only mode; production validation rejects
credits without compatibility projection. Do not set `HOSTED_AI_ALLOW_ANONYMOUS`.
See [`docs/event-log-only-deployment.md`](../event-log-only-deployment.md).

## Pulumi deployment

`apps/gcp` owns this topology. Follow
[`apps/gcp/README.md`](../../apps/gcp/README.md) for stack configuration, Nest
OpenAPI export, image bootstrap, validation, and spend-guard recovery. Do not
reproduce it with ad hoc `gcloud run deploy` commands.

```bash
curl -fsS "$NEST_OPENAPI_URL/api/docs-json" > apps/gcp/gateway.openapi.yaml
pnpm --filter @repo/gcp exec pulumi preview --stack staging --non-interactive
# Explicit approval required:
pnpm --filter @repo/gcp exec pulumi up --stack staging --non-interactive
```

Set `gcp:nestOpenApiPathPrefix: /api` for the exported Nest document. Gateway
public policy is method-specific in `apps/gcp/lib/api-gateway/policy.ts`; review
it whenever routes change. The package removes Better Auth routes in Firebase
mode and always removes non-production test-user routes.

Required Cloud Run v2 service settings:

- Nest digest/port 8080/runtime SA, `min=0`, max 3, concurrency 20, 1 vCPU,
  512 MiB, pool cap 2, `/health` startup/liveness, `/ready` readiness, and
  shutdown grace beyond eight seconds.
- No public invoker binding; only the gateway SA gets `run.invoker`. Keep network
  ingress `all` because API Gateway cannot reach internal-only Cloud Run; IAM is
  the direct-`run.app` boundary.
- The frontend is not part of this Pulumi package and is not deployed to Cloud Run.

Required API Gateway settings:

- Generate routes from Nest OpenAPI plus explicit AI/agentic metadata. Use
  Firebase issuer/JWKS/audience and method-level security with public exceptions
  for health/ready, public résumé read, waitlist join, docs, and preflight.
- Use backend IAM, preserve `X-Forwarded-Authorization`, strip forged identity
  headers, and lock direct `run.app`.
- CORS allows web origin, `Authorization`, `Content-Type`, `X-Run-Id`, and later
  `X-Firebase-AppCheck`; verify SSE streaming/timeouts.
- Set request-size/timeout/log limits. Quotas are not per Firebase UID; never
  embed a privileged browser API key.

## Compaction job

Reuse the Nest image and override the command:

- `node apps/nest/dist/jobs/event-log-compaction/main.js`
- one task, parallelism 1, zero retries, 300-second timeout, 1 vCPU, 512 MiB.
- `POSTGRES_POOL_MAX=1`, bounded retention, and `COMPACTION_DRY_RUN=true` first.
- Separate compaction SA with only the Postgres secret access.
- Cloud Scheduler OAuth SA gets `run.invoker` only on this job.
- Weekly schedule starts paused; enable only after dry-run and failure alerts.

See [`docs/nestjs/event-log-compaction.md`](event-log-compaction.md).

## Post-deploy verification

Use the gateway URL, not the direct Cloud Run URL.

1. `/health` returns `{"status":"ok"}` and `/ready` returns 200; do not route a
   revision with 503. Direct `run.app` invocation must be denied.
2. Missing/malformed/expired/wrong-project tokens are rejected before Cloud Run;
   confirm request counts/logs. Valid free tokens may reach Nest but must fail
   premium checks before costly work.
3. Exercise Firebase email/password and GitHub sign-in, résumé create/edit,
   sync, public résumé, waitlist, and AI SSE with CORS/preflight/bearer headers.
   Keep the exact `FRONTEND_URL` Origin check and no anonymous AI.
4. In event-log-only mode, confirm no projected `resume` row, legacy import and
   external agentic 503s, and hidden admin projection actions.
5. Once admin tooling lands, test claims, disable/unban, revocation, temporary
   expiry, and outbox recovery.

## Secret rotation

Add a new Secret Manager version, redeploy/update through Pulumi so Cloud Run
resolves it, and verify `/ready`. Rotate both members of optional pairs together.
ADC-based Firebase Admin needs no key-file rotation. Never print secret values.

## Rollback

- Keep Better Auth config and previous images until parity/reconciliation;
  shift Cloud Run traffic and redeploy the external frontend separately when
  origins/config/provider change.
- Roll back Gateway only with matching backend auth/header policy.
- Never run old code against incompatible migrations; restore a compatible DB
  snapshot and replay/reconcile outbox state when required.
- Pause Scheduler before destructive maintenance; compaction is not image-only
  rollback-safe after deletion.

## Cost and observability

- Start with `min=0`, max 3 Nest instances, concurrency 20, and DB pool cap 2.
- Budget alerts are not hard caps. The Pulumi spend guard consumes authenticated
  budget Pub/Sub notifications, scales Nest to zero, and pauses compaction. It is
  delayed and does not stop the external frontend, Postgres, storage, Gateway,
  or logging costs.
  Monitor Gateway 401/403/429, cold starts, DB connections, notification delivery,
  outbox backlog, and compaction failures.
- Cloud Armor needs preview Gateway load balancing and leaves the gateway URL
  reachable; it is not the initial hard abuse boundary.

## Origin checklist

- `VITE_NEST_API_URL` is the Nest API origin. `FRONTEND_URL` is the web origin.
- Firebase authorized domains and GitHub callback match the deployed web/gateway origins.
- Nest/gateway CORS and trusted origins include the exact web origin.
- Better Auth transitional cookies remain `Secure; SameSite=None` until removal.
- AI sends `Origin: $WEB_ORIGIN`, `X-Run-Id`, and bearer/App Check headers as enabled.
