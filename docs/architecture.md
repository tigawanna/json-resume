# Technical architecture — Agentic JSON Résumé

> **Migration status (2026-11-29):** this document describes the current Better
> Auth runtime. The target is Firebase bearer auth, API Gateway, and GCP Pulumi on
> `feat/firebase-auth-gcp`; see `docs/firebase-auth-gcp-migration.md`. Archived
> documents under `docs/do-not-reference/` are not authoritative.

## Product

A web app for maintaining a structured JSON résumé, tailoring it with an LLM,
and exporting a deterministic PDF from the same source. See [the product vision](vision.md)
for the product narrative.

## Repository layout

| Path                         | Role                                                            |
| ---------------------------- | --------------------------------------------------------------- |
| `apps/web`                   | TanStack Start app: UI, routes, local collections, PDF pipeline |
| `apps/nest`                  | Nest API: auth, sync, admin, agentic REST/RPC, hosted AI        |
| `apps/api`                   | Legacy Hono API and oRPC/OpenAPI tool surface                   |
| `apps/aws`                   | Legacy CDK deployment for the legacy API                        |
| `apps/gcp`                   | Planned Pulumi package for Cloud Run, API Gateway, and jobs     |
| `packages/db`                | Drizzle Postgres schema and migrations                          |
| `packages/isomorphic`        | Pure logic shared by web and Nest                               |
| `packages/ui`                | Shared React components                                         |
| `packages/typescript-config` | Shared tsconfig presets                                         |

## Runtime topology

```text
Browser (apps/web)
  React 19 + TanStack Start/Router/Query
  local event-sourced DB + browser-executed AI tools
        │  credentials: "include" → VITE_API_ORIGIN
        ▼
Nest (apps/nest)
  Better Auth, sync, admin, credits, public résumés, GitHub,
  agentic REST/RPC, hosted AI SSE orchestration
        │
        ▼
Postgres (packages/db Drizzle schema + migrations)
```

The browser owns UI state and local tools. Nest owns server authority. Postgres
owns persisted server data. Hosted AI is stateless on the server: the OpenRouter
key and model arrive in each request, tools execute in the browser, and Nest
does not read the database for those routes.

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
- Better Auth and product calls use the single canonical `VITE_API_ORIGIN`.
- The two production AI hooks call Nest SSE routes directly; `/api/ai/chat-lab`
  remains a dev-only web route.

## Nest API

All product routes live under `/api`, except `/health` and `/ready`.

- OpenAPI/Swagger is generated from Nest code at boot.
- Kubb generates the web client into `apps/web/src/services/nest/generated`.
- AI routes are excluded from Swagger because they are raw SSE, not JSON RPC.
- Global `AppAuthGuard` attaches the Better Auth user; `@Public()` still attaches
  the user but skips auth enforcement.
- `HOSTED_AI_ALLOW_ANONYMOUS` is only for desktop/local builds and must not be
  enabled in staging or production.

## Databases

There is one application env var: `POSTGRES_URL`.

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

See [testing](testing.md) and the [root README](../README.md) for database rules
and agent directives.

## Deployment

Docker is only the final artifact gate:

```bash
docker build -f apps/nest/Dockerfile -t ajr-nest:TAG .
docker build -f apps/web/Dockerfile \
  --build-arg VITE_API_ORIGIN="$NEST_ORIGIN" \
  --build-arg VITE_API_URL="$WEB_ORIGIN" \
  -t ajr-web:TAG .
```

Web `VITE_*` values are baked at build time. Nest reads origins at runtime.
Apply Drizzle migrations before deploying Nest. Build web with
`VITE_SYNC_PROJECTION_ENABLED=false` and deploy Nest with the same server flag.
See [the Cloud Run runbook](nestjs/cloud-run-staging.md),
[the event-log-only launch plan](event-log-only-deployment.md), and the active
[Firebase/GCP migration plan](firebase-auth-gcp-migration.md).
