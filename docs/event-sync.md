# Event sync (local-first vs managed)

The browser SQLite event log is the source of truth for anyone who never syncs.
Opening the workbench can still require a session for the app shell; that is not
the same as sending events upstream.

## Offline

Mutations always append to the local **outbox**. `syncEnabled` starts false.
Nothing is POSTed until the user turns on **Managed sync** in Settings _and_ they
have a signed-in session.

## Managed sync

- Transport sends `POST` / `GET` `/api/sync/events` with a Firebase ID token in
  `Authorization: Bearer`. The client cache is keyed by authenticated user and
  expiry; there is no cookie or alternate-provider fallback.
- No session → **401**. The client must not enable sync in that case.
- The server **ignores** any user id on the payload and writes
  `sync_event.user_id` from the authenticated principal.
- Pull is scoped to the authenticated user and `global_seq > since`, bounded to
  200 rows or 3.5 MB. Local-only chat collections and reset markers are excluded.
- Local collection rows are not rewritten with a user id for ownership; on the
  client, whatever is in OPFS is yours.

See [Firebase](firebase.md) for direct/gateway auth and [Deployment](deployment.md) for cutover gates.

## Projection

`resume`, `saved_project`, and the rest of the Drizzle tables are a **projection**
of `sync_event`, not a second source of truth. Launch runs with
`SYNC_PROJECTION_ENABLED=false`, so ordinary pushes do not materialize them.
Compatibility mode enables the Nest Postgres harvester; the `settings`
collection, `__*` markers, and local-only chat collections are never projected.
See `docs/nestjs/projection.md` for batching, failure handling, and repair.

## Compaction status

Server event-log squash and device compaction proposals exist. The launch target
is a weekly Cloud Run Job; scheduling is not provisioned yet. Client/library
compaction remains deferred: `compactOnClient` is still a stub, and unsent-outbox
coalescing, multi-device convergence tests, and library prune UX are not
implemented. See `docs/nestjs/event-log-compaction.md` for the server safety
model and `docs/nestjs/event-log-compaction-payload-discovery.md` for a
log-only candidate finder that is not what the job runs today.
