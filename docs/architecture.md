# Technical architecture — Agentic JSON Résumé

> **Runtime status (2026-11-30):** web and Nest are Firebase-only; Better Auth is
> removed. API Gateway/Cloud Run/Pulumi are implemented but not deployed or proven
> in staging. Production cutover is not authorized. See
> `docs/firebase-auth-gcp-migration.md`; `docs/do-not-reference/` is historical.

## Product

A web app for maintaining a structured JSON résumé, tailoring it with an LLM,
and exporting a deterministic PDF from the same source. See [the product vision](vision.md)
for the product narrative.

## Repository layout

| Path                         | Role                                                              |
| ---------------------------- | ----------------------------------------------------------------- |
| `apps/web`                   | TanStack Start app: UI, routes, local collections, PDF pipeline   |
| `apps/nest`                  | Nest API: auth, sync, admin, credits, agentic REST/RPC, hosted AI |
| `apps/api`                   | Legacy Hono API and oRPC/OpenAPI tool surface                     |
| `apps/aws`                   | Legacy CDK deployment for the legacy API                          |
| `apps/gcp`                   | Pulumi package for Cloud Run, API Gateway, jobs, and spend guard  |
| `packages/db`                | Drizzle Postgres schema and migrations                            |
| `packages/isomorphic`        | Pure logic shared by web and Nest                                 |
| `packages/ui`                | Shared React components                                           |
| `packages/typescript-config` | Shared tsconfig presets                                           |

## Runtime topology

```text
Browser (apps/web)
  React 19 + TanStack Start/Router/Query
  local event-sourced DB + browser-executed AI tools
        │  Firebase ID token → VITE_NEST_API_URL
        ▼
Direct/local: Nest (apps/nest)
Gateway:     API Gateway → Cloud Run/NestJS
             Firebase JWT    Google backend IAM + claim guards
        │
        ▼
Postgres (packages/db Drizzle schema + migrations)
```

Direct/local Nest requests use `Authorization: Bearer <Firebase ID token>`.
Behind API Gateway, Nest verifies a Google-signed backend token using
`GATEWAY_BACKEND_AUDIENCE` and `GATEWAY_SERVICE_ACCOUNT_EMAIL`, then reads the
already-validated Firebase claims from base64url `X-Apigateway-Api-Userinfo`.
Only the gateway service account may invoke Cloud Run. Gateway validates Firebase
signature, issuer, audience, and expiry; Nest still authorizes claims and bans.
Public routes ignore forwarded identity, so client-supplied user-info headers
cannot authenticate anonymous operations.

The browser owns UI state and local tools. Nest owns server authority. Postgres
owns persisted server data. Hosted AI checks Firebase identity, SQL entitlement,
and wallet before orchestration. The OpenRouter key and model arrive in each
request, tools execute in the browser, and conversation orchestration remains
stateless on the server.

The server event log is authoritative. Launch defaults to `SYNC_PROJECTION_ENABLED=false`:
Nest appends and pulls `sync_event` without materializing résumé/library tables.
The tables, SQL functions, and migrations stay in place for compatibility and
future premium, on-demand read models. Credits, legacy import, external agentic
reads, and projected-table maintenance are unavailable in this mode.

`@repo/event-log` owns bounded event-log compaction. The launch target schedules a
weekly Cloud Run Job; Nest uses the same service for the admin dry-run/manual
action. See [the compaction guide](nestjs/event-log-compaction.md). Setting
`SYNC_PROJECTION_ENABLED=true` restores the legacy projected read models and their
workers.

## Web app

- File-based TanStack Router routes under `apps/web/src/routes`;
  `routeTree.gen.ts` is generated.
- Local event-sourced TanStack DB collections hold résumé data, jobs, library
  items, settings, and chat transcripts. Some collections are `localOnly`.
- `apps/web/src/services/auth/` is Firebase-only; SDK wrappers live in
  `apps/web/src/lib/firebase/`. There is no provider switch or fallback.
- Product calls use `VITE_NEST_API_URL`, omit cookies, and attach a fresh Firebase
  bearer token. Sync uses an identity-keyed token cache.
- The two production AI hooks call Nest SSE routes directly; `/api/ai/chat-lab`
  remains a dev-only web route. These routes are not currently exposed by Gateway.

## Nest API

All product routes live under `/api`, except `/health` and `/ready`.

- OpenAPI/Swagger is generated from Nest code at boot.
- Kubb generates the web client into `apps/web/src/services/nest/generated`.
- AI and external agentic routes are excluded from the main Nest document.
- Global `AppAuthGuard` resolves a direct Firebase token or verified gateway
  identity. `@Public()` optionally attaches a user but skips auth enforcement.
- `HOSTED_AI_ALLOW_ANONYMOUS` is only for desktop/local builds and must not be
  enabled in staging or production.
- External agentic API keys are disabled until a replacement key system exists;
  agentic procedures currently reject API-key callers.

## Databases

There is one application database env var: `POSTGRES_URL`.

| Use                  | Database                                         |
| -------------------- | ------------------------------------------------ |
| Dev server/migration | native local Postgres `agentic_json_resume_nest` |
| Automated tests      | PGBoxDB disposable databases                     |
| Staging/production   | remote Postgres-compatible database              |

Tests never write to the native dev database. `pnpm --filter nest test:e2e`
always runs through the PGBoxDB wrapper, which sets `POSTGRES_URL` to a
PGBoxDB URL. Browser Playwright defaults to PGBoxDB as well.

## Shared logic

`@repo/isomorphic` contains executable logic used by both sides: tool
definitions, page tool packs, prompts, routing contracts, request schemas, and
route constants. The API contract is generated Swagger/OpenAPI, not a
hand-maintained interface package.

## Testing

- Nest unit tests: `pnpm --filter nest test`
- Nest E2E on PGBoxDB: `pnpm --filter nest test:e2e`
- Web unit tests: `pnpm --filter web test`
- Browser journeys: `pnpm test:e2e`
- Kubb freshness: `pnpm --dir apps/web gen:api:check`

See [testing](testing.md) and [the root README](../README.md) for database rules
and agent directives.

## Deployment

Docker builds the deployable backend artifact; routine development/tests do not use it:

```bash
docker build -f apps/nest/Dockerfile -t ajr-nest:TAG .
```

The frontend uses a separate non-Docker deployment. Web `VITE_*` values are baked
at build time; Nest reads origins at runtime. Apply Drizzle migrations before
deploying Nest. Build web with `VITE_SYNC_PROJECTION_ENABLED=false` and deploy Nest
with the same server flag.

See [the Cloud Run runbook](nestjs/cloud-run-staging.md),
[the event-log-only launch plan](event-log-only-deployment.md), and the active
[Firebase/GCP migration gates](firebase-auth-gcp-migration.md). No GCP deployment,
scheduled job, or production cutover has been performed.
