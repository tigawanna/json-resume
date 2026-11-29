# Event projection (compatibility mode)

Launch runs with `SYNC_PROJECTION_ENABLED=false`. In that mode this document
describes dormant compatibility code: tables/functions remain installed, but
ordinary writes do not invoke projection and projected readers return 503.

The Postgres event log (`sync_event`) is the source of truth. Ordinary tables
such as `resume` and `resume_experience` are **projections** of that log.
Pending events are expanded into them by SQL functions installed in migrations
`0003_common_purple_man.sql` and `0004_orange_expediter.sql` (`packages/db`):

- `materialize_sync_event(event)` — expands one event into its projection table.
- `harvest_pending(limit)` — serializes harvesters, claims a batch, materializes
  each event, records failures, writes durable résumé-charge work, and reports
  whether the queue drained.
- `requeue_failed_events(user_id)` — replays from the first failed event for
  each affected user so repaired events are applied in order.
- `claim_projection_charges(limit)` — leases durable charge work to a Nest
  worker with `SKIP LOCKED`.

There is **no `AFTER INSERT` trigger**. When compatibility projection is enabled,
projection starts after a sync push and is also recovered by `ProjectionWorker`,
which polls committed pending events after startup and crashes.

## How it works

1. **The client pushes events.** `POST /api/sync/events` inserts events grouped
   by `txId` in one transaction. `eventId` is idempotent, `user_id` comes from
   the session, and only registered sync collections are accepted.
2. **Nest starts projection in compatibility mode.** `SyncPushService` calls
   `EventLogProjectionService.catchUp()` only when `SYNC_PROJECTION_ENABLED=true`.
   The worker uses the same loop under the same flag.
3. **Postgres serializes and claims a batch.** A transaction-scoped advisory
   lock prevents concurrent harvesters from applying `global_seq` ranges out of
   order. Rows are then selected in `global_seq` order.
4. **Each event is expanded.** Skip-list collections are stamped. Unmapped or
   unregistered collections enter the failure outbox. Product rows are upserted
   with owner-scoped conflict rules; deletes are owner-scoped.
5. **Charge work is committed atomically.** A successful `resume` insert writes
   a `sync_projection_charge` row in the same transaction as `projected_at`.
   `ProjectionChargeService` leases and processes those rows with retry/backoff,
   so a process crash cannot lose a charge.
6. **The loop continues until drained.** A batch reports `processed`, `pending`,
   and `drained`. The 50-round safety cap returns an explicit backlog instead of
   claiming completion. Destructive maintenance requires `drained: true`.
7. **Maintenance is serialized with writers.** Rebuild, backup/empty, truncate,
   and restore take an exclusive event-log advisory lock. Sync writers take the
   shared lock, so concurrent events cannot fall between a backup snapshot and
   its delete.

## Collection boundary

`projection_table_for()` is an explicit allowlist of product collections. Auth,
credit, waitlist, organization, session, OAuth, and public-share tables are not
projectable, even if a row bypasses the HTTP DTO. Adding a product table requires
adding it to both the TypeScript registry and the SQL allowlist.

`resumeExperienceBullet` and `resumeEducationBullet` do not have `user_id`.
Their ownership is derived from `resume_experience` / `resume_education`; the
materializer locks and verifies the parent before insert/update/delete. A child
can never reference another user's parent.

Payload keys are translated camelCase → snake_case and intersected with real
columns. Epoch-millisecond values land in `timestamptz` columns, `id`/`user_id`
come from the event, and `embedding` is never written from a client payload.
Partial updates are supported: absent columns remain untouched.

## Failure outbox

Projection failures live in `sync_event` itself:

| Column                 | Meaning                            |
| ---------------------- | ---------------------------------- |
| `projection_attempts`  | Number of materialization attempts |
| `projection_failed_at` | Terminal failure marker            |
| `projection_error`     | Truncated error message            |

Transient errors retry up to three times. Terminal failures receive
`projected_at` so they stop blocking the queue, but are excluded from the admin
`applied=yes` filter and remain pinned during squash. Requeue replays from the
first failed event for each user, preserving order with later events.

```sql
select global_seq, event_id, collection_id, projection_attempts, projection_error
from sync_event
where projection_failed_at is not null
order by global_seq;
```

Admin event responses expose attempts, failure time, and error text.

## Credits and legacy imports

Charge work stores the event's **server timestamp**, not a client-supplied
`createdAt`. `CREDITS_START_AT` therefore cannot be bypassed by backdating a
payload. SQLite → Postgres seed imports preserve source server timestamps.

The full seed (`db:seed:postgres`) copies table rows directly and does not run
projection. The event-only seed (`db:seed:postgres:events`) inserts missing
events, marks only those inserted events pending, and drains them through the
same SQL harvester. Existing events are left untouched.

## Tests

- Unit: batch loop, retry-at-zero-processed, cap/backlog refusal, CSRF, config,
  readiness, shutdown, and pool error handling.
- E2E: real Postgres migrations, allowlist enforcement, parent-scoped child
  rows, ordering/concurrency, contiguous frontier, outbox/requeue, durable
  charge processing, concurrent wallet debits, and backup/maintenance routes.
