---
name: testing
description: >-
  Run this repo's unit, Nest E2E, and Playwright tests on PGBoxDB. Use when
  choosing test commands, env vars, Playwright ports, Firebase Auth Emulator
  for tests, or how Nest/web E2E provision databases. Do not use for writing
  Nest Test.createTestingModule (nestjs-testing) or generic PGBoxDB CLI
  (pgboxdb). Pair with testing-strategy for what to assert.
---

# Tests

What to prove is `testing-strategy`. Nest `Test.createTestingModule` is
`nestjs-testing`. Disposable Postgres isolation is `pgboxdb`.

## Run tests first

From the repo root:

```bash
# unit tests, no database
pnpm test

# Nest E2E on disposable PGBoxDB
pnpm --filter nest test:e2e

# one Nest E2E file
pnpm --filter nest test:e2e -- test/ai

# browser journeys (Playwright) on disposable PGBoxDB
pnpm test:e2e

# browser smoke subset only
pnpm --dir apps/web test:e2e:smoke

# list browser tests without running them
pnpm --dir apps/web exec playwright test --list
```

Do not set database env vars for those commands. The Nest wrapper and Playwright
config start/reuse PGBoxDB and inject the URL.

| Command                              | DB                        | Auto-provisioned? | What it does                          |
| ------------------------------------ | ------------------------- | ----------------- | ------------------------------------- |
| `pnpm test`                          | none                      | —                 | all workspace unit tests              |
| `pnpm --filter nest test`            | none                      | —                 | Nest unit tests                       |
| `pnpm --filter nest test:e2e`        | PGBoxDB                   | yes               | Nest HTTP/E2E, isolated DBs           |
| `pnpm test:e2e`                      | PGBoxDB                   | yes               | web Playwright + Nest E2E, sequential |
| `pnpm --dir apps/web test:e2e:smoke` | PGBoxDB                   | yes               | Playwright `@smoke` only              |
| `pnpm --filter web test`             | none                      | —                 | web unit tests                        |
| `pnpm --dir apps/web gen:api:check`  | no DB, needs running Nest | —                 | Kubb freshness against Nest OpenAPI   |

Docker is not used by any test command. It is only the Cloud Run image gate;
see `docs/deployment.md`. Browser journeys to keep: `apps/web/e2e/TODO.md`.

## One-time setup

```bash
pnpm install
pnpm --dir apps/web exec playwright install chromium
pnpm exec pgboxdb run
```

`pgboxdb run` is optional because both E2E entrypoints call it, but running it
once makes the runtime available. Default port `55430`; it does not touch
Postgres on `:5432`.

Native dev database (not tests): role `dennis`, database
`agentic_json_resume_nest`, `127.0.0.1:5432`. `apps/nest/.env` points at it.
Fresh machine:

```bash
sudo -u postgres psql -c "CREATE ROLE dennis LOGIN PASSWORD 'dennis' CREATEDB;"
sudo -u postgres psql -c "CREATE DATABASE agentic_json_resume_nest OWNER dennis;"
```

```bash
POSTGRES_URL="$(grep '^POSTGRES_URL=' apps/nest/.env | cut -d= -f2-)" \
  pnpm --filter @repo/db db:migrate:postgres
```

## Disposable DB

PGBoxDB is the only place test writes happen.

**Nest E2E.** `pnpm --filter nest test:e2e` runs
`apps/nest/scripts/with-pgboxdb.ts`: `pgboxdb run --json` → `POSTGRES_URL` for
Vitest → each app creates `nest_test_<uuid>`, migrates, seeds `personas`,
drops on close. Direct `vitest` without `POSTGRES_URL` fails instead of using
dev data. `test:e2e:pgbox` aliases `test:e2e`.

**Browser E2E.** `apps/web/playwright.config.ts` does not reuse a stale
Nest/web server on the test ports. URL order: `E2E_POSTGRES_URL`, then
`TEST_DATABASE_URL`, else `pgboxdb run --json`. `apps/web/scripts/setup-postgres.ts`
drops and recreates the named database, then spawned servers/workers get
`E2E_POSTGRES_URL`. Never point this at a database you want to keep.

## Env

Normal local testing: nothing to set.

Dev server uses native DB via `apps/nest/.env`: `pnpm --filter nest dev` and
`pnpm --filter web dev`.

| Variable            | When                                                |
| ------------------- | --------------------------------------------------- |
| `PGBOXDB_PORT`      | PGBoxDB must not use `55430`                        |
| `E2E_POSTGRES_URL`  | Playwright must use another DB (it will be reset)   |
| `TEST_DATABASE_URL` | Fallback alias for `E2E_POSTGRES_URL`               |
| `POSTGRES_URL`      | Dev server and migrations; E2E wrappers override it |

Do not commit or print PGBoxDB URLs. Wrappers read `pgboxdb --json`. Playwright
starts a dedicated Auth Emulator on `:9199` from root `firebase.e2e.json`; no
live Firebase credentials. Manual Firebase: `apps/web` `pnpm firebase:deploy`
and `pnpm firebase:emulate`.

Playwright injects `POSTGRES_URL`, `FRONTEND_URL`, `GITHUB_CLIENT_ID` /
`GITHUB_CLIENT_SECRET` / `GITHUB_API_BASE_URL` (mock), `VITE_NEST_API_URL`,
`VITE_E2E=true`, `VITE_FIREBASE_AUTH_EMULATOR_HOST`,
`VITE_FIREBASE_PROJECT_ID=test-firebase`, `FIREBASE_AUTH_EMULATOR_HOST`.

Port defaults: `PLAYWRIGHT_PORT` `3041`, `PLAYWRIGHT_NEST_PORT` `5041`,
`PLAYWRIGHT_GITHUB_MOCK_PORT` `3052`, `PGBOXDB_PORT` `55430`.

## Auth in tests

Use fake Firebase principals/verifiers, `MOCK_AUTH`, or the Auth Emulator.
Never live Firebase credentials in ordinary tests. Cover direct Firebase
bearer and gateway auth separately. Gateway tests must reject missing,
malformed, expired, wrong-audience, or forged user info and require the
expected Google backend token/service account. Cover identity mapping,
cross-user access, bans, roles, entitlements, claim upgrade/downgrade, outbox
retry, and cache isolation. Gateway staging must prove invalid Firebase tokens
never reach Cloud Run, direct `run.app` is denied, and public method policy is
explicit. The Floci REST deploy script is local smoke only.
