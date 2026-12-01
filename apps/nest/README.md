# Nest API (`apps/nest`)

> **Authentication:** Firebase bearer identity is the only product auth runtime.
> Better Auth was removed after the dev-only dataset was retired. API Gateway
> identity forwarding and production cutover checks live in
> `docs/firebase.md` and `docs/deployment.md`. Do not move this work to Hono.

HTTP backend for **agentic-json-resume**. Nest owns Firebase identity mapping, Postgres access, API secrets, managed sync, credits/waitlist, admin tooling, hosted AI streams, and the external agentic (oRPC) surface. The web app talks to it with Firebase ID tokens through a Kubb client generated from Nest’s OpenAPI document.

This process is **not** proxied through the web app (`:3040`) or Hono (`:3100`). Hit Nest directly on `PORT` (default **5040**).

| Owns                                                     | Lives in              |
| -------------------------------------------------------- | --------------------- |
| Tables, relations, SQL migrations                        | `packages/db`         |
| Credit / waitlist policy constants                       | `packages/isomorphic` |
| HTTP, Firebase/Gateway identity, guards, sync, AI, admin | `apps/nest`           |

## What it serves

| Area               | Routes (prefix `/api` unless noted) | Notes                                                                                                              |
| ------------------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Auth               | `/me`, `/viewer`                    | Firebase bearer identity and stable Postgres user mapping                                                          |
| Waitlist & credits | `/waitlist`, `/credits`             | Join/claim; wallet + ledger; résumé spend when `CREDITS_ENABLED=true`                                              |
| Managed sync       | `/sync/events`, `/sync/compact`     | Device event push/pull and compaction proposals                                                                    |
| Public résumés     | `/public-resumes`                   | Published snapshots                                                                                                |
| GitHub             | `/github`                           | Search / list for import flows                                                                                     |
| Legacy import      | library + résumé controllers        | Migrated remote-library reads                                                                                      |
| Admin              | `/admin/*`                          | Stats, users, waitlist, credits, table browser, event-log — see [docs/nestjs/admin.md](../../docs/nestjs/admin.md) |
| AI                 | `/ai/*`                             | SSE dashboard / résumé chat (TanStack AI + OpenRouter)                                                             |
| Agentic            | `/agentic/*`                        | oRPC + its own OpenAPI/Scalar for external agents                                                                  |
| Probes             | `GET /health`, `GET /ready`         | Root paths, outside `/api` and OpenAPI                                                                             |

Auth, waitlist, credits, rate limits, and sync details: [docs/nestjs/auth-waitlist-credits.md](../../docs/nestjs/auth-waitlist-credits.md).

## Setup

```bash
# from repo root
pnpm install
cp apps/nest/.env.example apps/nest/.env   # fill secrets; see comments in the file
POSTGRES_URL="$(grep '^POSTGRES_URL=' apps/nest/.env | cut -d= -f2-)" \
  pnpm --dir apps/nest db:migrate:postgres
pnpm --dir apps/nest dev
```

Dev scripts load `apps/nest/.env`. Schema changes are generated and applied from `packages/db` — Nest does not run Drizzle Kit or migrate at boot.

| Script                                     | Purpose                        |
| ------------------------------------------ | ------------------------------ |
| `pnpm --dir apps/nest dev`                 | Watch mode                     |
| `pnpm --dir apps/nest start`               | One-shot start                 |
| `pnpm --dir apps/nest start:prod`          | `node dist/main` after `build` |
| `pnpm --dir apps/nest db:migrate:postgres` | Apply Postgres migrations      |
| `pnpm --dir apps/nest test` / `test:e2e`   | Vitest unit / e2e              |

## OpenAPI & web client

No checked-in OpenAPI file; Nest builds the document at boot (`src/bootstrap/configure-app.ts`).

| What         | Path             | Example (`PORT=5040`)               |
| ------------ | ---------------- | ----------------------------------- |
| Scalar UI    | `/api/docs`      | http://localhost:5040/api/docs      |
| OpenAPI JSON | `/api/docs-json` | http://localhost:5040/api/docs-json |

OpenAPI `servers` is `SERVER_URL/api`, so Scalar lists paths like `/me` against that base. The document exposes bearer security only.

From the web app, with Nest running:

```bash
pnpm --dir apps/web gen:api
```

That regenerates `apps/web/src/services/nest/generated/` from the live document (`NEST_OPENAPI_URL` optional). Browser origin is `VITE_NEST_API_URL`. Set it; the web app does not fall back to localhost.

## Auth model (short)

Routes are **authenticated by default** (`AppAuthGuard`). Use `@Public()` for anonymous access and `@Roles({ roles: ['admin'] })` for admin. Banned users get 403. Direct requests use Firebase bearer tokens; Gateway requests verify the Google backend token before trusting `X-Apigateway-Api-Userinfo`. `PremiumGuard` protects viewer credit routes, and hosted AI checks premium plus the SQL wallet before orchestration.

E2e overrides `MOCK_AUTH` and sends `x-mock-user: <user id>` (role comes from the DB row). Dev-only: `ADMIN_BYPASS_SECRET` + `x-admin` header for a synthetic admin — refused in production.

Global rate limiting uses `ThrottlerGuard` with counters in `rate_limit_counter` (shared across instances). Default 100/min; features can tighten with `@Throttle`.

## Tests

```bash
pnpm --dir apps/nest test
pnpm --dir apps/nest test:e2e
pnpm --dir apps/nest test:cov
```

E2e specs use an empty migrated Postgres database plus `personas` fixtures. `test:e2e` always runs through the PGBoxDB wrapper, which sets the single `POSTGRES_URL` to a disposable PGBoxDB database; the persistent dev database is never written by tests. Auth uses `x-mock-user` against a real seeded user row.

## Deployment

Build once, run `node dist/main` (`pnpm start:prod`). Set `NODE_ENV=production`, `POSTGRES_URL`, `POSTGRES_POOL_MAX`, and HTTPS non-loopback `SERVER_URL`, `FRONTEND_URL`, and `GITHUB_API_BASE_URL` values. Production also requires `FIREBASE_PROJECT_ID`, `GATEWAY_BACKEND_AUDIENCE`, and `GATEWAY_SERVICE_ACCOUNT_EMAIL`. GitHub OAuth and Observe credentials are optional key pairs. Listen on `PORT` and bind `0.0.0.0` in a container. Migrate **before** starting the new version:

```bash
pnpm --dir apps/nest db:migrate:postgres
```

`main.ts` handles `SIGTERM`/`SIGINT`, marks readiness down immediately, waits 500 ms for the load balancer to observe 503s, then closes the Nest app and Postgres pool; it force-exits before an 8s deadline. Idle sockets stay open 65s so a load balancer with a longer idle timeout does not see resets. Point liveness at `/health` and readiness at `/ready`. Readiness uses a 1.5 s query timeout and verifies the event-log tables (plus projection functions in compatibility mode), not just database connectivity. Logs are JSON with credential fields redacted.

Throttler counters share `rate_limit_counter`, so multiple instances share one budget. Launch uses `SYNC_PROJECTION_ENABLED=false` and leaves credits unset. Compatibility projection plus `CREDITS_ENABLED=true` is required for résumé charges; keep web’s `VITE_SYNC_PROJECTION_ENABLED` and `VITE_CREDITS_ENABLED` aligned. The standalone compaction job is `dist/jobs/event-log-compaction/main.js`.

## Observability

[NestJS Observe](https://observe.nestjs.com) is wired in `AppModule` and turns on in `production` when both `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` are set. Outside production, or without keys, it records nothing.

```bash
npx @nestjs/observe link   # writes the key pair into .env
```

`/health` and `/ready` are excluded from traces.
