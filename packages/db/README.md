Drizzle schemas, imported as TypeScript source from one package with explicit dialect folders.

```text
src/
  sqlite/                 # Turso + local SQLite
    schema/
    zod/
    index.ts
    migrations.ts
  postgres/               # Neon + local Postgres
    schema/
    zod/
    migrations/
    index.ts
    migrations.ts

drizzle/
  sqlite/migrations/
```

`vp build` writes `dist/`. `vp dev` is `vp build --watch`.

## Database commands

Run these from this package. Copy `.env.example` to `.env` first.

SQLite/Turso track:

```bash
pnpm --dir packages/db db:generate
pnpm --dir packages/db db:migrate
pnpm --dir packages/db db:push
pnpm --dir packages/db db:studio
```

Postgres track:

```bash
pnpm --dir packages/db db:generate:postgres
pnpm --dir packages/db db:migrate:postgres
```

Seed projected SQLite tables into Postgres (idempotent, works against remote targets):

```bash
pnpm --dir packages/db db:seed:postgres --dry-run
pnpm --dir packages/db db:seed:postgres
```

Event-log import (Firebase UID remap, no harvest) lives in
[`dev/admin-cli`](../../dev/admin-cli/README.md):

```bash
pnpm --filter @repo/admin-cli start -- migrate-events --dry-run
```

See [scripts/seed-postgres/README.md](scripts/seed-postgres/README.md) for table-seed options.

## Event-log projection functions

These functions are dormant in event-log-only launch mode. The schema stays in
place for compatibility and future on-demand read models.

Migration `0003_common_purple_man.sql` installs the harvester used by the Nest
API in compatibility mode:

- `harvest_pending(limit integer)` — claims pending `sync_event` rows with
  `FOR UPDATE SKIP LOCKED`, calls `materialize_sync_event` for each, stamps
  `projected_at`, writes durable charge work, and returns
  `{ processed, pending, drained }`.
- `requeue_failed_events(user_id text)` — clears `projection_failed_at` and
  friends so the rows are harvested again.

Collection ids use an explicit table allowlist, and payload keys map to columns
through `information_schema.columns`. Unmapped collections are marked failed on
the first attempt and appear in the outbox
(`where projection_failed_at is not null`). See
[`docs/event-log.md`](../../docs/event-log.md) for the full contract and step-by-step flow.

## Imports

Prefer explicit dialect exports:

```ts
import { resume } from "@repo/db/sqlite/schema/resume";
import { resume } from "@repo/db/postgres/schema/resume";
```

Legacy `@repo/db/schema/*`, `@repo/db/zod`, and `@repo/db/migrations` aliases still point to SQLite so web/API can migrate incrementally. Do not replay SQLite migrations against Postgres.
