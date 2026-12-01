> **DO NOT REFERENCE — ARCHIVED.** This document is historical and out of scope
> for the Firebase Auth + Google Cloud migration and current build/run work. Do
> not follow its architecture, commands, environment variables, or rollout
> advice. Use the root `AGENTS.md`, `docs/firebase.md`, and `docs/deployment.md`.

# Cloudflare premium runtime

Status: future design, not deployed. This does not block the event-log-only
Cloud Run launch.

## Intent

Cloudflare is the edge auth and premium-agent runtime, not a second canonical
writer. Postgres remains the durable audit/event store. Premium users get an
isolated SQLite-backed Durable Object only when they opt in, rather than
materializing tables for every account.

## Target topology

```text
Browser
  -> Cloudflare Worker (Better Auth session, rate limit, API key scope)
       -> D1 (auth/session index, waitlist, credits)
       -> Nest on Cloud Run (IAM + short-lived signed user assertion)
       -> Postgres canonical event log

Premium browser / remote agent
  -> Cloudflare Worker (same auth and entitlement check)
       -> PremiumObject(userId) [SQLite-backed Durable Object]
            -> hydrate from upstream snapshot/events
            -> run agent iteratively against local collections
            -> append signed events back through Worker -> Nest
```

The browser never receives D1 credentials or a broad Durable Object token. The
Worker authorizes every request and derives `userId` from the verified session.
Nest never queries D1 on the request path.

## Phase 1 — auth gateway

1. Create `apps/cloudflare` with Wrangler, Hono routing, local D1, and tests.
2. Proxy `/api/*` to Nest unchanged first. Put Nest behind Cloud Run IAM and
   require a short-lived internal user assertion from the Worker.
3. Move Better Auth to Worker/D1. Generate its schema with Better Auth tooling;
   do not hand-write auth migrations.
4. Keep stable Better Auth user IDs in Postgres. Mirror identity changes through
   an idempotent outbox/inbox path.
5. Move `/me` and `/viewer` reads to indexed D1 lookups. Invalidate sessions at
   cutover and test ban/role/logout/password-reset behavior.
6. Shadow requests against Nest before switching each route. Unauthorized or
   rate-limited traffic must not wake Nest.

D1 is a good fit for indexed auth/session/waitlist/credit records. A custom auth
Durable Object is unnecessary unless measurements prove a per-user serialization
need.

## Phase 2 — premium entitlement and snapshot

1. Add an explicit `premium_agent` entitlement in D1, with status, expiry, and a
   stable operation/idempotency key.
2. On first premium request, the Worker creates `PremiumObject(userId)`.
3. The object hydrates a SQLite schema matching the browser collections and a
   sync cursor. Initial data comes from a read-only upstream event snapshot or a
   paged `global_seq > cursor` pull through an authenticated service path.
4. Use Hyperdrive with a **read-only** Postgres role if the object reads Postgres
   directly. Writes still go through the Worker/Nest command endpoint.
5. Store `backendId`, last applied `global_seq`, applied event IDs, schema version,
   and a snapshot watermark in the object. Hydration must be restart-safe.

## Phase 3 — iterative agent and sync-back

- Run the same TanStack DB collection semantics against Durable Object SQLite so
  browser and remote-agent behavior match.
- Agent reads/writes are local to the object and serialized by the object's
  single-writer model.
- Every mutation gets a stable `eventId`, `txId`, `clientId`, schema version, and
  client timestamp before it leaves the object.
- The Worker forwards batches to Nest with the verified user assertion. Nest
  stamps ownership, deduplicates by `eventId`, assigns the global sequence, and
  commits the event plus any durable side effect atomically.
- The object advances its cursor only after Nest acknowledges the batch. Lost
  responses replay the same event IDs; they do not duplicate events.
- Pull newer upstream events by cursor, deduplicate again, and apply them locally.
- Never let the object write directly to canonical Postgres tables. Its SQLite
  copy is an iterative working copy, not the audit authority.
- Reset/rebuild rotates backend identity and forces rehydration; do not merge a
  stale object into the new log.

## Data ownership

| Data                        | Authority                           |
| --------------------------- | ----------------------------------- |
| Auth/session index          | Cloudflare D1                       |
| Waitlist/credit wallet      | Cloudflare D1 after its own cutover |
| Premium entitlement         | Cloudflare D1                       |
| Premium working collections | Durable Object SQLite               |
| Canonical résumé events     | Postgres `sync_event`               |
| Published résumé snapshots  | Existing Postgres snapshot table    |
| Audit/admin event history   | Postgres                            |

D1 domain writes and their outbox rows must commit in one D1 batch. A relay
delivers to Nest at least once; Nest deduplicates and acknowledges after commit.
After edge cutover, do not re-enable stale Nest writers for the same domain.

## Cost controls

Official pricing checked 2026-11-29:

- D1 Free: 5 million rows read/day, 100,000 rows written/day, 5 GB total storage.
- SQLite Durable Objects Free: 100,000 requests/day, 13,000 GB-s/day, 5 million
  rows read/day, 100,000 rows written/day, 5 GB stored data.
- Workers Paid is $5/month and includes 1 million DO requests, 400,000 GB-s,
  25 billion rows read, 50 million rows written, and 5 GB of SQLite storage before
  overage.
- Hyperdrive is included on Free/Paid; Free allows 100,000 database queries/day.

Controls:

- Create premium objects lazily and delete them promptly after entitlement expiry.
- Hibernate WebSockets; avoid timers and in-memory state that prevent hibernation.
- Batch event sync instead of one request per mutation.
- Keep indexes narrow; D1/DO SQLite billing counts rows scanned, not just rows
  returned.
- Set object SQLite size and row-count budgets; alarm before the free limits.
- Cap premium users initially and require an explicit paid tier before enabling
  broad DO access.
- Keep a Cloudflare spend cap/alerts where available. Stored data can continue to
  charge after compute is paused.
- Do not move free-tier users to Durable Objects. Their browser already has a
  capable local SQLite working copy.

## Rollout gates

1. Pass-through Worker + IAM-protected Nest.
2. Better Auth/D1 with stable IDs and full auth tests.
3. Waitlist/credits D1 with atomic wallet invariants and reconciliation.
4. Read-only premium snapshot for a handful of invited users.
5. Event sync-back with retry, duplicate, reset, and cross-user isolation tests.
6. Remote-agent read/write only after browser/agent parity is proven.

Rollback is per route before edge writes. After D1/DO owns writes, roll forward
or migrate; never switch authority back to stale Nest tables.

## References

- https://developers.cloudflare.com/d1/platform/pricing
- https://developers.cloudflare.com/durable-objects/platform/pricing
- https://developers.cloudflare.com/workers/platform/pricing
- https://developers.cloudflare.com/hyperdrive/platform/pricing
