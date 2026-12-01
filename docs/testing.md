# Tests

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

You normally set **no** database env vars before running those commands. The
Nest wrapper and the Playwright config start/reuse PGBoxDB and inject the URL
themselves.

---

## What each test command uses

| Command                              | DB used                   | Auto-provisioned? | What it does                          |
| ------------------------------------ | ------------------------- | ----------------- | ------------------------------------- |
| `pnpm test`                          | none                      | —                 | all workspace unit tests              |
| `pnpm --filter nest test`            | none                      | —                 | Nest unit tests                       |
| `pnpm --filter nest test:e2e`        | PGBoxDB                   | yes               | Nest HTTP/E2E suites, isolated DBs    |
| `pnpm test:e2e`                      | PGBoxDB                   | yes               | web Playwright + Nest E2E, sequential |
| `pnpm --dir apps/web test:e2e:smoke` | PGBoxDB                   | yes               | Playwright `@smoke` journeys only     |
| `pnpm --filter web test`             | none                      | —                 | web unit tests                        |
| `pnpm --dir apps/web gen:api:check`  | no DB, needs running Nest | —                 | Kubb freshness against Nest OpenAPI   |

Docker is **not** used by any test command. It is only the final artifact gate
for Cloud Run images; see `docs/nestjs/cloud-run-staging.md`.

---

## One-time setup

```bash
pnpm install
pnpm --dir apps/web exec playwright install chromium
pnpm exec pgboxdb run
```

`pgboxdb run` is optional because both E2E entrypoints call it themselves, but
running it once makes the runtime available immediately. It picks/keeps its own
port (`55430` by default) and does not touch Postgres on `:5432`.

The native dev database is separate:

```text
role:     dennis
database: agentic_json_resume_nest
host:     127.0.0.1
port:     5432
```

`apps/nest/.env` already points at it. If it is missing on a fresh machine:

```bash
sudo -u postgres psql -c "CREATE ROLE dennis LOGIN PASSWORD 'dennis' CREATEDB;"
sudo -u postgres psql -c "CREATE DATABASE agentic_json_resume_nest OWNER dennis;"
```

Apply migrations to the native dev DB (not tests) with:

```bash
POSTGRES_URL="$(grep '^POSTGRES_URL=' apps/nest/.env | cut -d= -f2-)" \
  pnpm --filter @repo/db db:migrate:postgres
```

---

## What the disposable DB is actually for

PGBoxDB is a local Postgres-compatible runtime for short-lived databases. It
is the only place test writes happen.

### Nest E2E

`pnpm --filter nest test:e2e` runs `apps/nest/scripts/with-pgboxdb.ts`:

1. Calls `pgboxdb run --json` and takes the connection URL.
2. Passes it to Vitest as `POSTGRES_URL`.
3. Each E2E test app creates a fresh database named `nest_test_<uuid>`.
4. Migrations run inside that fresh database and `personas` fixtures are seeded.
5. The database is dropped when the test app closes.

So no test writes to `agentic_json_resume_nest`. A direct `vitest` invocation
has no `POSTGRES_URL` and fails loudly instead of silently using dev data.

`test:e2e:pgbox` is an alias for `test:e2e`.

### Browser E2E

`apps/web/playwright.config.ts` resolves a database URL in this order. It does
**not** reuse a stale Nest/web server on the test ports, because that process
could still be running against the pre-migration text schema.

1. `E2E_POSTGRES_URL` if set.
2. `TEST_DATABASE_URL` if set.
3. Otherwise `pgboxdb run --json`.

`apps/web/scripts/setup-postgres.ts` drops and recreates the named database
before the run, then the spawned web/Nest servers and workers receive it as
`E2E_POSTGRES_URL`. Never point this at a database you want to keep.

---

## Required env by situation

### Normal local testing

Nothing to set. Use the commands at the top of this file.

### Dev server

Uses the native dev DB via `apps/nest/.env`:

```bash
pnpm --filter nest dev
pnpm --filter web dev
```

### Advanced overrides

| Variable            | When you need it                                    |
| ------------------- | --------------------------------------------------- |
| `PGBOXDB_PORT`      | PGBoxDB must use a different port than `55430`      |
| `E2E_POSTGRES_URL`  | You deliberately want Playwright to use another DB  |
| `TEST_DATABASE_URL` | Fallback alias for `E2E_POSTGRES_URL`               |
| `POSTGRES_URL`      | Dev server and migrations; E2E wrappers override it |

Do not commit or print PGBoxDB connection URLs. The wrappers read them from
`pgboxdb --json` and pass them through the environment only. Playwright also
requires the Firebase CLI; its config starts a dedicated Auth Emulator on
`:9199` using the root `firebase.e2e.json`, with no live Firebase credentials.
For manual Firebase work, `apps/web` exposes `pnpm firebase:deploy` and
`pnpm firebase:emulate`; extra flags are forwarded to the Firebase CLI.

---

## Values injected by Playwright

Relevant values for Playwright-spawned servers and workers:

| Variable                           | Value                   |
| ---------------------------------- | ----------------------- |
| `POSTGRES_URL`                     | derived from the E2E DB |
| `FRONTEND_URL`                     | web origin              |
| `GITHUB_CLIENT_ID`                 | fixed test id           |
| `GITHUB_CLIENT_SECRET`             | fixed test secret       |
| `GITHUB_API_BASE_URL`              | mock GitHub origin      |
| `VITE_NEST_API_URL`                | Nest origin             |
| `VITE_E2E`                         | `true`                  |
| `VITE_FIREBASE_AUTH_EMULATOR_HOST` | dedicated Auth Emulator |
| `VITE_FIREBASE_PROJECT_ID`         | `test-firebase`         |
| `FIREBASE_AUTH_EMULATOR_HOST`      | Nest uses the emulator  |

Ports can be overridden if busy:

| Variable                      | Default |
| ----------------------------- | ------- |
| `PLAYWRIGHT_PORT`             | `3041`  |
| `PLAYWRIGHT_NEST_PORT`        | `5041`  |
| `PLAYWRIGHT_GITHUB_MOCK_PORT` | `3052`  |
| `PGBOXDB_PORT`                | `55430` |

---

## Authentication test policy

- Use fake Firebase principals/verifiers, `MOCK_AUTH`, or the Auth Emulator. Never
  use live Firebase credentials in ordinary tests.
- Cover direct Firebase bearer auth and gateway auth separately. Gateway tests
  must reject missing, malformed, expired, wrong-audience, or forged user info and
  require the expected Google backend token/service account.
- Cover identity mapping, cross-user access, bans, roles, entitlements, claim
  upgrade/downgrade, outbox retry/reconciliation, and cache isolation.
- Gateway staging tests must prove invalid Firebase tokens never reach Cloud Run,
  direct `run.app` is denied, and public method policy is explicit.
- The Floci REST deploy script is a local smoke path only; it does not replace
  real staging proof. External agentic API-key callers are expected to be rejected
  until a replacement key system is designed.

## Test policy

Keep a small number of end-to-end journeys. Unit and integration tests cover
pure rules; browser tests cover cross-boundary behavior that cannot be checked
without the real app. See `apps/web/e2e/TODO.md` for the retained browser journeys.
