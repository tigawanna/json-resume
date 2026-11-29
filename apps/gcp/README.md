# GCP Pulumi deployment

Pulumi TypeScript for the Firebase/API Gateway/Cloud Run target topology. This
package is implemented and tested with Pulumi runtime mocks; no GCP deployment,
scheduler execution, or production migration has been run.

> **Firebase cutover is not ready yet.** API Gateway can validate Firebase ID
> tokens, but `apps/nest` still needs its bearer verifier, identity mapping, and
> claim/ban guards. Do not deploy the Firebase stack until migration phase 2
> lands. Gateway validation is not a replacement for Nest authorization.

## Managed resources

- Required Google Cloud APIs, Artifact Registry, and separate runtime identities
  for Nest, compaction, Scheduler, Gateway, Pub/Sub push, and the spend guard.
- IAM-private Cloud Run v2 Nest service (`min=0`, bounded instances/concurrency/pool).
  Only the Gateway service account receives `roles/run.invoker`. Network ingress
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
managed here; `gcp:frontendUrl` is used only for Nest CORS/trusted origins.

## Layout

| Path                               | Responsibility                                        |
| ---------------------------------- | ----------------------------------------------------- |
| `bin/app.ts`                       | Pulumi entrypoint and stack outputs                   |
| `lib/config/`                      | Validated `gcp:*` stack configuration                 |
| `lib/platform/`                    | API enablement                                        |
| `lib/iam/`, `lib/secrets/`         | Runtime identities and secret access                  |
| `lib/cloud-run/`, `lib/scheduler/` | Services, compaction job, weekly schedule             |
| `lib/api-gateway/`                 | Nest OpenAPI import and Gateway policy                |
| `lib/budget/`, `lib/spend-guard/`  | Budget notifications and shutdown wiring              |
| `runtime/`                         | Standalone spend-guard container                      |
| `test/`                            | Pulumi mocks, OpenAPI policy, and guard runtime tests |

## Prerequisites

- Pulumi CLI 3, Node 22.22.1+, pnpm 10.27.0, and ADC with permission to manage the
  target project, service accounts, IAM, Gateway, Scheduler, Pub/Sub, and budget,
  plus `iam.serviceAccounts.actAs` on the runtime identities.
- A billing account linked to the project and permission to create budgets and
  grant the Cloud Billing service agent Pub/Sub Publisher on the budget topic.
- Firebase Authentication configured in `gcp:firebaseProjectId`.
- Reachable Postgres and committed migrations applied from the control plane.
- Existing Secret Manager secrets for Postgres and the transitional Better Auth
  secret. Configure both names or neither for the optional GitHub and Observe pairs.
- Immutable Nest/guard image digests in Artifact Registry.

The Pulumi CLI was unavailable in the implementation environment, so `preview`
and `up` were intentionally not run.

## Configuration and OpenAPI

```bash
cp apps/gcp/Pulumi.dev.yaml.example apps/gcp/Pulumi.dev.yaml
pnpm --filter @repo/gcp exec pulumi stack init dev
# Edit apps/gcp/Pulumi.dev.yaml; never put secret values in it.
```

Export the running Nest document, then deploy with the `/api` server base path
made explicit:

```bash
curl -fsS "$NEST_OPENAPI_URL/api/docs-json" > apps/gcp/gateway.openapi.yaml
# gcp:apiSpecPath: ./gateway.openapi.yaml
# gcp:nestOpenApiPathPrefix: /api
```

`lib/api-gateway/openapi.ts` prefixes Nest paths, adds health/docs/preflight
operations, replaces cookie security with Firebase security, and routes every
operation through the private IAM-authenticated Nest backend. In Firebase mode it
removes Better Auth `/api/auth/*` routes; non-production `/api/test-users` is
always removed. AI/agentic routes are absent from the main Nest document and are
not exposed by this Gateway.

Review `lib/api-gateway/policy.ts` whenever public endpoints change. Public policy
is method-specific: `GET /api/public-resumes/{id}` is anonymous, while `PATCH` on
the same path still requires Firebase. CORS preflight is forwarded to Nest, which
reflects the configured trusted origin and requested headers.

Backend authentication replaces `Authorization` with a Google identity token and
moves the client token to `X-Forwarded-Authorization`. Nest must verify the Google
identity before trusting that forwarded header (or verified user-info payload);
client-supplied identity headers are never authority. Direct `run.app` access is
blocked by IAM, not by trusting header names.

## Images and first apply

Build/push Nest using
[`docs/nestjs/cloud-run-staging.md`](../../docs/nestjs/cloud-run-staging.md).
The frontend uses its separate non-Docker deployment. Build the guard with its
runtime directory as context:

```bash
docker build -f apps/gcp/runtime/Dockerfile \
  -t "$REGION-docker.pkg.dev/$PROJECT_ID/ajr/spend-guard:$TAG" apps/gcp/runtime
```

Artifact Registry must contain the images before the first full apply. If the
`ajr` repository does not exist, bootstrap it once and adopt it into Pulumi:

```bash
gcloud services enable artifactregistry.googleapis.com --project "$PROJECT_ID"
gcloud artifacts repositories create ajr --repository-format=docker \
  --location "$REGION" --project "$PROJECT_ID"
pnpm --filter @repo/gcp exec pulumi import \
  gcp:artifactregistry/repository:Repository images \
  "projects/$PROJECT_ID/locations/$REGION/repositories/ajr" --stack dev
```

After images and secrets exist:

```bash
pnpm --filter @repo/gcp exec pulumi preview --stack dev --non-interactive
# Explicit approval required:
pnpm --filter @repo/gcp exec pulumi up --stack dev --non-interactive
```

Keep `gcp:schedulerPaused=true` and `gcp:compactionDryRun=true` until a manual
dry-run and failure alerts are understood. Point `gcp:serverUrl` at the Gateway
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
4. Returns success only after both targets are disabled; failures return 503 so
   Pub/Sub redelivers. Lower or duplicate messages never re-enable anything.

It does not stop the external frontend, Postgres, storage, Gateway, logging, or
the guard itself. Those costs remain, and external frontend costs are outside
this project-scoped budget. Monitor notification delivery separately; no alert
does not mean spending is safe.

To recover, resolve the spend issue, set `gcp:schedulerPaused=false`, and run
`pulumi up` to restore desired service/scheduler state. Verify Nest automatic
scaling and Scheduler state afterward. The guard has no resume/enable permission.

## Local validation

```bash
pnpm --filter @repo/gcp check-types
pnpm --filter @repo/gcp test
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
