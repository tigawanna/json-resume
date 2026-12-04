# Seed Postgres from local SQLite

Copies rows from a SQLite file into the Postgres schema in this package. Both dialects share the
same table and column names, so values are converted by the **target** column type:

- epoch-millisecond integers → `timestamptz`
- JSON text → `jsonb`
- `0` / `1` → `boolean`
- SQLite blobs → `bytea`

Tables are inserted in foreign-key order, and serial sequences are advanced after the load.

## Run

```bash
# preview, writes nothing
pnpm --dir packages/db db:seed:postgres --dry-run

# local Postgres (POSTGRES_URL from the environment or apps/nest/.env)
pnpm --dir packages/db db:seed:postgres

# a different target, e.g. staging or production
POSTGRES_URL='postgresql://…' pnpm --dir packages/db db:seed:postgres --confirm-prod

# only some tables (their dependencies are added automatically)
pnpm --dir packages/db db:seed:postgres --tables resume,sync_event
```

Run migrations first: `pnpm --dir apps/nest db:migrate:postgres`.

Event-log import (your dump user only, Firebase UID remap, no `harvest_pending`)
is [`dev/admin-cli` migrate-events](../../../dev/admin-cli/README.md).

## Behaviour

- Default is **upsert** on the primary key — re-running is safe and updates existing rows.
- `--insert-only` leaves existing rows untouched.
- `--truncate --force` deletes target rows first, then loads. Use for a clean mirror only.
- Remote hosts require `--confirm-prod`; destructive runs require `--force`.
- Credentials are never printed. Only host, port and database name appear in the report.
- Each table is verified by checking that its source primary keys exist in the target.

## Notes

- The default source is `.local-db/json-resume.db`; override with `--from <path>`.
- Backup tables such as `sync_event_backup_*` are not part of the schema and are skipped.
- If the target already contains a row with the same unique key but a different primary key,
  Postgres will report a unique violation. Clean the conflict or use `--truncate --force`.
- Requires Node 22+ (`node:sqlite` fallback) or `better-sqlite3` from this package's dev deps.
