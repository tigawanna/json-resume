# Event log

The browser SQLite log is source of truth for anyone who never syncs. When
**Managed sync** is on, Nest appends the same events to Postgres `sync_event`.
Projected tables (`resume`, `resume_experience`, …) are optional read models.
Compaction is a Node process that talks to Postgres — it does not boot Nest.

| Layer   | Path                                              | Role                                    |
| ------- | ------------------------------------------------- | --------------------------------------- |
| Domain  | `packages/event-log/`                             | Squash, checkpoints, advisory locks     |
| Planner | `packages/isomorphic/src/sync/squash-plan.ts`     | Replay-safe delete plan                 |
| Push    | `apps/nest/src/sync/sync-push.service.ts`         | Authenticated append + sequence         |
| Job     | `apps/nest/src/jobs/event-log-compaction/main.ts` | Cloud Run entry: DB + `compactEventLog` |
| Admin   | `EventLogCompactionService`                       | Manual / dry-run HTTP squash            |
| SQL     | `packages/db` migrations `0003`, `0004`           | Compatibility projection harvester      |

```mermaid
flowchart LR
  device[Device OPFS log]
  nest[Nest POST /api/sync/events]
  pg[(sync_event)]
  job[Cloud Run Job]
  proj[SQL harvester]
  device -->|push JWT| nest
  nest -->|advisory locks then insert| pg
  job -->|compactEventLog| pg
  nest -.->|only if SYNC_PROJECTION_ENABLED| proj
  proj -.-> pg
```

---

## Why an event log, not tables

Event sourcing is an old idea. We did not pick it to be clever. We started with
ordinary tables. That works until the API is down, or you want a desktop or
phone app that is still useful on a plane. A CRUD backend **is** the product;
without it the UI is empty.

The event log turns that around. The browser (OPFS + TanStack DB) materializes
résumés, library rows, jobs, forms. Routes talk to **local** collections. The
network only carries **diffs**: insert / update / delete events. Sync with
another device and talk to the AI need Nest. Almost everything else does not.
Desktop and mobile can reuse the same log later; the groundwork is already
that split.

We do **not** materialize SQL `resume` tables on the server today
(`SYNC_PROJECTION_ENABLED=false`). Nothing on the server reads those rows for
the product UI. Projecting them would be extra write load for no reader.

An AI agent is the interesting future reader. Exposing normalized tables over
MCP forces the agent to invent the same event payloads the client already
knows how to write. A cleaner shape: the same TanStack DB collections inside a
**Durable Object** (or similar isolate). Mutations there are the same
full-row events the browser already syncs. Reconciliation is “another device,”
not a second API dialect.

---

## Scale: one table, many events

“What if a trillion events land in `sync_event`?” Same question every event
log hits. We are not there. We also did not ignore it.

**Cheap path we already run:** compaction. For one entity, keep the create
(or the last full snapshot) and fold expired updates into **the latest full
payload**. A chain of 16 writes becomes one or two rows. Replay still has a
complete row. Integrity of _current_ state is unchanged; we drop history the
client no longer needs after retention. Repeat every week. That is how 16k
seed events became 1k in the local squash test — not a new database.

**If a single Postgres table actually hurts:**

- **DynamoDB** (or similar): partition key = `user_id`, sort key = timestamp /
  `global_seq`. Each user’s log is its own partition.
- **CockroachDB** (or similar): range partition / locality by `user_id` so one
  user’s events sit on the same range, not a hot global append.

Neither is the runtime today. Postgres + per-user advisory locks + bounded
squash is the bet until measurements say otherwise.

---

## Managed sync

Mutations always append to the local **outbox**. `syncEnabled` starts false.
Nothing is POSTed until **Managed sync** is on in Settings **and** there is a
signed-in session. Opening the workbench can still require a session for the
app shell; that is not sending events upstream.

- Transport: `POST` / `GET` `/api/sync/events` with a Firebase ID token
  (`Authorization: Bearer`). Cache is keyed by user and expiry. No cookie, no
  other auth provider.
- No session → **401**. Do not enable sync in that case.
- The server **ignores** any user id on the payload and stamps
  `sync_event.user_id` from the principal.
- Pull: that user, `global_seq > since`, cap 200 rows or 3.5 MB. Local-only
  chat collections and reset markers are excluded.
- OPFS rows are not rewritten with a server user id. Whatever is in OPFS is
  yours on that device.

Client/library squash is still deferred: `compactOnClient` is a stub. Unsent
outbox coalescing, multi-device convergence tests, and library prune UX are
not implemented. Server squash is the Cloud Run Job below.

See [Firebase](firebase.md) and [Deployment](deployment.md).

---

## 1. Append-only log

Each mutation is a row: `insert` / `update` / `delete`, keyed by
`(user_id, collection_id, key)`, ordered by `global_seq`. Clients pull
`global_seq > cursor`, so **gaps after squash are fine**.

Browser `collections.resume.insert` writes a **full row**. The contract is
`resumeSchema` in `@repo/isomorphic/resume/rows`: `id` (UUIDv7), `userId`,
name fields, embeddable columns, numeric `createdAt` / `updatedAt`. Updates
replace that whole object, not a JSON patch.

```ts
export function isFullSnapshot({ key, type, payload }) {
  return (
    type !== "delete" &&
    payload.id === key &&
    typeof payload.createdAt === "number" &&
    typeof payload.updatedAt === "number"
  );
}
```

A payload missing those timestamps is treated as a **partial**. Compaction
refuses to drop history that would leave only a patch.

---

## 2. Pessimistic locks

Postgres **advisory locks** serialize writers without locking the whole table.
Keys are `hashtext('ajr:event-log')` (log-wide) and `hashtext('ajr:user:<id>')`
(one user).

**Push waits** (`pg_advisory_xact_lock`). Sequence `N+1` must not commit
before `N` or pull has a permanent hole.

```ts
await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtext('ajr:event-log'))`);
await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ajr:user:${userId}`}))`);
```

Shared on the global key: many users can push at once. Exclusive on the user
key: that user's push, sequence assignment, and squash are one-at-a-time.

**Compaction tries** (`pg_try_advisory_xact_lock`). A busy user is skipped,
not blocked for the whole job.

```ts
const globalLock = await tx.execute(
  sql`select pg_try_advisory_xact_lock_shared(${GLOBAL_LOCK}) as locked`,
);
if (globalLock.rows[0]?.locked !== true) return false;
const userLock = await tx.execute(
  sql`select pg_try_advisory_xact_lock(hashtext(${`ajr:user:${userId}`})) as locked`,
);
return userLock.rows[0]?.locked === true;
```

**Destructive admin** (rebuild, backup, truncate) takes the **exclusive**
global lock. Shared push/compaction cannot run in that window, so events
cannot land between a snapshot and a delete.

```ts
await db.execute(sql`select pg_advisory_xact_lock(hashtext('ajr:event-log'))`);
```

**Projection** (when enabled) uses a third key, `hashtext('ajr:projection')`,
inside `harvest_pending`, so harvesters cannot apply `global_seq` ranges out
of order. Charge workers use `FOR UPDATE SKIP LOCKED` on
`sync_projection_charge`.

Same lock **order** everywhere: global, then user. No deadlock from crossed
acquire.

---

## 3. Compaction (shipped)

A weekly Cloud Run **Job** starts a container and runs a Node script. Scheduler
POSTs GCP's Jobs API (`:run`). The process is not an HTTP handler.

```ts
const { db, pool } = createEventLogDatabase({
  url: env.POSTGRES_URL,
  poolMax: env.POSTGRES_POOL_MAX,
});
const result = await compactEventLog({
  db,
  retentionMs: env.COMPACTION_RETENTION_MS,
  dryRun: env.COMPACTION_DRY_RUN === "true",
  maxUsers: env.COMPACTION_MAX_USERS,
  maxEventsPerUser: env.COMPACTION_MAX_EVENTS_PER_USER,
  timeBudgetMs: env.COMPACTION_TIME_BUDGET_MS,
});
```

Per user, in a short transaction: try locks → load events after the watermark
→ `planSquash` → delete seqs → advance `sync_squash_state`.

```ts
for (const userId of userIds) {
  if (Date.now() - startedAt >= config.timeBudgetMs) break;
  const pass = await compactUser({ db, userId, config });
  result.removed += pass.removed;
}
```

Candidates are users who still have events **older than retention** **after**
`squashed_through_seq`, oldest `squashed_at` first, `LIMIT` (default 100, cap
500). The extra table is a **job cursor**, not a second source of truth. Lose
it and the next pass rescans from seq 0 — slower, still correct.

```ts
const hasExpiredEvents = sql`exists (
  select 1 from ${syncEvent}
  where ${and(
    eq(syncEvent.userId, user.id),
    gt(syncEvent.globalSeq, sql`coalesce(${syncSquashState.squashedThroughSeq}, 0)`),
    lt(syncEvent.serverTimestamp, new Date(before)),
  )}
)`;
```

The watermark only moves forward:

```ts
squashedThroughSeq: sql`greatest(${syncSquashState.squashedThroughSeq}, ${through})`,
```

`planSquash` keeps, per `(collectionId, key)`:

- the latest **delete** tombstone, or
- the latest **full snapshot**, or
- if the tail is still a partial update: the last insert/full snapshot **and**
  every later partial.

Pinned: `__*` protocol collections; in compatibility mode, unprojected /
failed events. Only `server_timestamp < before` (default 7 days) may be
removed. The latest replay-safe row stays even if it is old.

```ts
if (!last || last.pinned || event.pinned || event.at >= options.before) continue;
if (last.type !== "update" || last.snapshot) {
  if (event.order === last.order) continue;
  remove.push(event);
}
```

Defaults: 5,000 events per user, 500-row delete chunks, 120s internal budget
inside a 300s Cloud Run timeout. One user in flight can overrun the budget;
the next users are skipped.

---

## 4. Alternative: discover from the log

Not what the job runs. Valid here because device ids are **UUIDv7** and
updates are **full rows**. Group by `payload->>'id'` (or `key`);
`count(*) > 1` on updates **is** the prune queue. After a correct squash each
id has one snapshot, so the next pass finds nothing — progress lives in
`sync_event`, no watermark table.

```sql
select payload->>'id' as payload_id, count(*) as update_count
from sync_event
where type = 'update'
  and payload->>'id' = key
  and jsonb_typeof(payload->'createdAt') = 'number'
  and server_timestamp < now() - interval '7 days'
group by payload->>'id'
having count(*) > 1
order by update_count desc
limit 100;
```

Then load that id's ordered events, `planSquash`, delete. Keep the per-user
advisory lock. A count-of-updates query misses insert+delete-only rows and
must not treat `{ name }` patches as snapshots.

---

## 5. Projection (compatibility, launch off)

`SYNC_PROJECTION_ENABLED=false` at launch: SQL functions stay installed;
ordinary pushes do not harvest; projected readers 503.

When on: `POST /api/sync/events` still only inserts the log. Nest then calls
`harvest_pending`. There is **no `AFTER INSERT` trigger**.

1. Advisory lock `ajr:projection`, claim a `global_seq` batch.
2. `materialize_sync_event` upserts/deletes the allowlisted table.
   CamelCase payload → snake_case columns; `embedding` never from the client.
3. Child rows (`resumeExperienceBullet`, …) lock and verify the parent owner.
4. Successful `resume` insert writes `sync_projection_charge` in the same
   transaction as `projected_at`.
5. Loop until drained (50-round cap returns backlog, not fake completion).

Failures stay on `sync_event`: `projection_attempts`, `projection_failed_at`,
`projection_error`. Terminal failures get `projected_at` so they stop blocking
the queue, stay pinned during squash, and admin `applied=yes` excludes them.

```sql
select global_seq, event_id, collection_id, projection_attempts, projection_error
from sync_event
where projection_failed_at is not null
order by global_seq;
```

`requeue_failed_events(user_id)` replays from the first failure so order is
preserved. Charge timestamps use **server** time, not client `createdAt`.

---

## 6. Who calls it

| Caller                                           | Nest runtime?         |
| ------------------------------------------------ | --------------------- |
| Cloud Run Job → `main.ts`                        | No. Image reuse only. |
| Admin `POST …/squash`                            | Yes. Thin adapter.    |
| `packages/event-log` tests / `scripts/manual.ts` | No.                   |

```bash
POSTGRES_URL="$POSTGRES_URL" COMPACTION_DRY_RUN=true \
  node apps/nest/dist/jobs/event-log-compaction/main.js
```

| Variable                         | Default              |
| -------------------------------- | -------------------- |
| `COMPACTION_RETENTION_MS`        | `604800000` (7 days) |
| `COMPACTION_DRY_RUN`             | `false`              |
| `COMPACTION_MAX_USERS`           | `100`                |
| `COMPACTION_MAX_EVENTS_PER_USER` | `5000`               |
| `COMPACTION_TIME_BUDGET_MS`      | `120000`             |

Pulumi: Cloud Run Job `cravfted-event-log-compactor`, one task, no retries, 512 MiB.
Scheduler `cravfted-weekly-compactor` starts **paused** and dry-run. Scheduler
HTTP success is “execution started,” not “squash finished.” Alert on
`event_log_compaction_failed`.

Weekly five minutes at 1 vCPU / 512 MiB is designed to stay inside Cloud Run
Jobs' free tier. Paused Scheduler jobs still count toward the
three-job allowance. Database storage is separate.
