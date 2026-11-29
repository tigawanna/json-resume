# Event sync (local-first vs managed)

The browser SQLite event log is the source of truth for anyone who never syncs. Opening the workbench can still require a session for the app shell; that is not the same as sending events upstream.

## Offline

Mutations always append to the local **outbox**. `syncEnabled` starts false. Nothing is POSTed until the user turns on **Managed sync** in Settings _and_ they have a signed-in session.

## Managed sync

- Client transport: `POST` / `GET` `/api/sync/events` with cookie credentials.
- No session → **401**. The client must not enable sync in that case.
- The server **ignores** any user id on the payload and writes `sync_event.user_id` from the session.
- Pull is `WHERE user_id = session.user.id AND global_seq > since`.
- Local collection rows are not rewritten with a user id for ownership; on the client, whatever is in OPFS is yours.

## Projection

`resume`, `saved_project`, and the rest of the Drizzle tables are a **projection** of `sync_event`, not a second source of truth. Server-side projection now runs in Nest via the Postgres harvester, not the old `/api/cron/project-sync-events` route. The `settings` collection, `__*` markers and local-only chat collections are never projected. See `apps/nest/docs/projection.md` for the flow, batching, failure outbox and repair path.
