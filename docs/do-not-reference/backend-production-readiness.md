> **DO NOT REFERENCE — ARCHIVED.** This document is historical and out of scope
> for the Firebase Auth + Google Cloud migration and current build/run work. Do
> not follow its architecture, commands, environment variables, or rollout
> advice. Use the root `AGENTS.md`, `docs/firebase.md`, and `docs/deployment.md`.

# Backend production-readiness audit and remediation

## Status

The standalone Nest backend is ready for a staging deployment. It is **not yet an unconditional production go-live**: the code-level release blockers found during the audit have been fixed, but the migration rehearsal, production secret configuration, staging smoke test, and rollback rehearsal still need to be completed.

This document explains what was found, why it mattered, why each remediation was
chosen, and what evidence now supports the release decision. The launch plan now
uses event-log-only mode; projection sections below describe compatibility code
that stays installed but dormant. See `docs/event-log-only-deployment.md`.

## Scope

The audit covered:

- `apps/nest` bootstrap, authentication, authorization, configuration, health, shutdown, AI, admin, sync, credits, and database access.
- The new Postgres event-log projector in `packages/db`.
- Event-log rebuild, backup, restore, truncate, squash, and compaction flows.
- SQLite-to-Postgres seed/backfill tooling.
- Docker runtime construction and deployment documentation.
- Automated tests and the presence of a checked-in CI gate.

The deploy target is `apps/nest` on the `standalone-api-migration` line of work. The legacy Hono API and AWS CDK deployment were not the target of this audit.

## Executive summary

The backend had a solid base: authenticated-by-default guards, explicit CORS origins, real Postgres migrations, disposable database tests, a non-root Docker image, and separate liveness/readiness routes. The risks were concentrated in the new event projection system and in production-only behavior that ordinary request tests did not exercise.

The most serious issues were:

1. Any matching public table could be projected from a client event, including auth, credit, waitlist, organization, and public-share tables.
2. Experience and education bullet rows had no `user_id`, so the original generic projector could not safely materialize them.
3. `SKIP LOCKED` prevented duplicate claims but did not preserve global event order.
4. Projection could stop with a backlog while callers assumed it had drained.
5. Rebuild and backup/empty operations could delete source-of-truth events under backlog or concurrent push conditions.
6. Résumé credit charging happened after projection committed, creating a crash window where a résumé could be created without a durable charge.
7. Concurrent charges could lose wallet debits because balances were read without row locking.
8. Cookie-authenticated Nest routes had no CSRF validation, while production cookies use `SameSite=None`.
9. Readiness only checked `select 1`, so an unmigrated database could receive traffic.
10. There was no checked-in CI/release gate.

The remediation favors database-enforced invariants, durable work records, explicit failure signals, and serialization at the correct transaction boundary rather than relying on timing or request-local assumptions.

---

## Projection audit and fixes

### 1. Unrestricted table projection

#### Original problem

The SQL materializer converted a client-controlled `collectionId` from camelCase to snake_case and projected into any matching table in the `public` schema. The push DTO accepted any non-empty string.

Owner predicates prevented a user from updating another user's existing row, but they did not prevent creating privileged rows owned by the attacker. Examples included organization membership, credit ledger entries, waitlist entries, public résumé snapshots, sessions, accounts, and OAuth rows.

This was a release-blocking authorization flaw.

#### Why the fix is structured this way

A TypeScript-only allowlist would not be sufficient. A bug, internal caller, migration, seed, or future code path could bypass the DTO and call the database directly. The database therefore needs to enforce the same boundary.

The fix has two layers:

- `apps/nest/src/sync/sync.dto.ts` validates that the collection is known before the request reaches the service.
- `SyncPushService` repeats the check as defense in depth.
- `projection_table_for()` in migration `0003_common_purple_man.sql` contains an explicit SQL allowlist of product collections.

The SQL allowlist is intentionally not dynamic. Adding a new product collection now requires a deliberate code and migration review instead of silently exposing every future table.

#### Result

Auth, billing, waitlist, organization, session, OAuth, and public-share tables are not projectable, even when a row bypasses the HTTP boundary. Regression tests cover both HTTP rejection and direct database insertion attempts.

### 2. Child rows without `user_id`

#### Original problem

`resume_experience_bullet` and `resume_education_bullet` are owned through their parent rows and do not have a `user_id` column. The generic materializer always inserted or deleted using `user_id`, so these registered collections could not project correctly.

The previous TypeScript projector also stamped some of these events as successful without materializing them, which created an upgrade problem: existing logs could contain terminal-looking events whose projected rows were missing.

#### Why the fix is parent-scoped

Adding `user_id` to the child tables would duplicate ownership state and create a risk of divergence between a child and its parent. The parent is already the authoritative ownership boundary.

`materialize_sync_event()` now special-cases these two collections:

- Insert/update verifies and locks the referenced parent row.
- The parent must belong to the event's authenticated user.
- Update verifies the existing child's parent ownership as well as the new parent ownership.
- Delete joins through the parent and applies the owner predicate there.
- The dynamic upsert repeats the parent ownership check in SQL so the protection does not depend only on a prior application check.

Migration `0004_orange_expediter.sql` resets historically stamped child events so the new parent-scoped materializer replays them during cutover.

#### Result

Child rows can be inserted, partially updated, and deleted safely. A child cannot reference another user's parent. Child-before-parent ordering is retried once the parent becomes available.

### 3. Global ordering under concurrency

#### Original problem

The harvester selected pending rows with:

```sql
order by global_seq
for update skip locked
```

`SKIP LOCKED` prevents two workers from claiming the same row, but it does not prevent one worker from claiming sequence 1 while another skips it and commits sequence 2 first. If both events update the same row, the older event can overwrite the newer value.

The same problem could occur within one Nest process because concurrent requests could call `catchUp()` simultaneously.

#### Why an advisory lock was chosen

A transaction-scoped PostgreSQL advisory lock provides a database-wide serialization point without adding a lock table or requiring an external queue. It works across Nest instances and is automatically released on commit or rollback.

`harvest_pending()` now acquires:

```sql
pg_advisory_xact_lock(hashtext('ajr:projection'))
```

before selecting work. All cooperating harvesters therefore apply `global_seq` ranges in order. `SKIP LOCKED` remains as protection against non-cooperating legacy projectors during a rollout, but it is no longer the ordering mechanism.

Requeue and backup restore also preserve ordering:

- Requeue replays from the first failed event for each affected user, including later events for that user.
- Restore marks affected users' events pending and replays their logs in order.

#### Result

Concurrent harvesters cannot commit older values after newer values. Tests exercise concurrent harvester calls and verify the newest event wins.

### 4. Backlog reporting and crash recovery

#### Original problem

`catchUp()` stopped after 50 batches of 500 events. It also stopped when `processed` was zero, even if rows had failed their first attempt or were locked. Callers could not distinguish “fully drained” from “stopped with work remaining.”

Projection was only triggered by pushes and admin actions. A process crash after event insertion but before projection could leave product tables stale indefinitely.

#### Why the new result is explicit

`harvest_pending()` now returns:

```json
{
  "processed": 0,
  "pending": 0,
  "drained": true
}
```

`EventLogProjectionService.catchUp()` returns the same shape to callers. Sync push responses include `projectionPending` when a backlog remains.

Retries continue within the same catch-up call when rows fail their first attempt. If the 50-round safety cap is reached, the result says `drained: false` instead of implying success.

`ProjectionWorker` polls committed pending events on startup and every two seconds thereafter. It uses the same serialized harvester, so multiple instances remain safe.

Destructive maintenance calls `catchUp({ requireDrained: true })` and refuses to proceed if a backlog remains.

#### Result

A crash no longer permanently strands committed events, and callers can no longer confuse a capped run with a drained queue.

### 5. Rebuild, backup, empty, truncate, and restore safety

#### Original problem

Rebuild loaded projection rows and later deleted the event log in separate operations. A concurrent push could commit between those steps and be erased.

Backup-and-empty copied the log and deleted it in separate statements under `READ COMMITTED`. A push committing after the backup snapshot but before the delete could be deleted without being backed up.

Rebuild also assumed `catchUp()` had drained, which was not guaranteed.

#### Why event-log writer serialization was added

Sync writers now take a shared transaction advisory lock on `ajr:event-log`. Maintenance operations take the exclusive lock.

This creates a clear contract:

- Multiple sync writers can proceed concurrently.
- Maintenance excludes sync writers for the entire critical section.
- Backup snapshot, projection catch-up, and delete occur while writers are excluded.
- Rebuild catches up and verifies drainage before replacing logs.
- Restore replays affected users while writers are excluded.

The lock is transaction-scoped, so crashes release it automatically.

#### Result

Concurrent pushes cannot fall between a backup and its delete, or between a rebuild's row read and log replacement. Maintenance refuses to destroy logs while projection work remains.

### 6. Durable résumé charge outbox

#### Original problem

The SQL harvester committed `projected_at` and returned charge instructions afterward. Nest then performed the charge in a separate operation.

If Nest crashed between those steps, the résumé remained projected but no durable record existed to retry the missing charge. Generic credit errors were logged and swallowed.

#### Why an outbox was chosen

The projection and the charge intent must commit atomically. The charge itself may involve wallet allocation, ledger writes, and insufficient-credit handling, so it should not be embedded blindly inside the generic materializer.

Migration `0004_orange_expediter.sql` adds `sync_projection_charge`. A successful `resume` insert writes a charge row in the same transaction as the projection stamp. The row is uniquely keyed by `eventId`.

`claim_projection_charges()` leases pending rows with `FOR UPDATE SKIP LOCKED`, a two-minute lease, and retry scheduling. `ProjectionChargeService` processes leases and records completion or backoff.

Crashes are safe:

- Before projection commits: neither the row nor charge intent exists.
- After projection commits: the charge intent exists and remains claimable.
- During charging: the lease expires and another instance can retry.
- After charging: the unique ledger idempotency key prevents a double charge.

The outbox stores the event's server timestamp rather than a client-supplied `createdAt`, preventing users from backdating payloads to bypass `CREDITS_START_AT`.

#### Result

Credit work survives crashes and is retried durably without double charging.

### 7. Concurrent wallet debits

#### Original problem

`ResumeCreditSpendService` read a wallet, computed new absolute balances, and later wrote them without locking the wallet row. Two different résumé charges could both read the same balance and both write the same decremented value.

#### Why row locking is sufficient here

All balance mutation for a user can be serialized by locking that user's `credit_wallet` row. The charge transaction now:

1. Reads the wallet `FOR UPDATE`.
2. Rechecks the idempotency key inside the transaction.
3. Computes the debit from the locked balance.
4. Inserts ledger rows and updates the wallet.

This avoids lost updates without introducing a distributed lock or external Redis dependency.

#### Result

Concurrent charges for different résumés serialize correctly, and the final wallet balance matches the ledger.

### 8. Seed/backfill and squash correctness

#### Seed problems

The old seed tool emitted every target column, substituting `null` for missing SQLite columns. New non-null projection columns therefore caused standard SQLite sources to fail.

Event-only seed copied `projected_at` unchanged, so an empty Postgres target received the log but not the projected rows.

#### Seed fixes

- Missing columns with defaults or nullable values are omitted so Postgres defaults apply.
- Missing required columns fail early with a clear error.
- Insert column lists and parameter lists are derived from the same source shape.
- Event-only mode tracks newly inserted event IDs, marks only those events pending, and drains them through `harvest_pending`.
- The full load runs in one transaction and rolls back on failure.
- Target-only operational tables such as `sync_projection_charge` are excluded from SQLite source requirements.

#### Squash problem

Updates may be partial. The old squash rule treated the latest update as a full row snapshot, so it could delete the full insert and retain only a partial update.

#### Squash fix

Squash now uses the newest insert or delete as a full-state anchor:

- Events before that anchor may be removed.
- The anchor itself is retained.
- Every later partial update is retained.
- Update-only history without a full insert is never squashed.

Terminal projection failures are pinned so squash cannot silently remove the evidence needed for repair.

### 9. Frontier and admin failure visibility

#### Original problem

`last_projected_seq` advanced to the maximum stamped sequence even when lower pending holes existed. A fresh installation could also project events without creating the singleton `sync_backend` row.

Terminal failures received `projected_at`, causing the admin `applied=yes` filter to label them successful. The admin event response did not expose failure details.

#### Fixes

- `last_projected_seq` now advances only across a contiguous applied prefix.
- The backend singleton is created if absent.
- `applied=yes` excludes rows with `projection_failed_at`.
- Admin event responses expose attempts, failure time, and error text.
- Failed rows remain pinned during squash.

---

## Production runtime hardening

### CSRF protection

Production Better Auth cookies use `Secure; SameSite=None`. CORS prevents attackers from reading responses but does not stop a cross-site HTML form from sending a state-changing request.

`assertCsrfProtection()` now validates unsafe Nest requests:

- A present `Origin` must exactly match a trusted origin.
- Browser Fetch Metadata without a verifiable Origin is rejected.
- Non-browser clients without Origin or Fetch Metadata remain supported.
- Better Auth routes keep their own CSRF handling.
- Hosted AI keeps its existing exact-Origin contract and uses `@SkipCsrf()` only because it performs that check itself.

Tests cover untrusted origins, duplicate Origin headers, cross-site metadata, trusted browser requests, and non-browser clients.

### Environment validation

Production now refuses to start with:

- HTTP or loopback public URLs.
- Wildcard trusted origins.
- A `BETTER_AUTH_SECRET` shorter than 32 characters.
- `HOSTED_AI_ALLOW_ANONYMOUS`.
- A development admin bypass secret.
- Only one half of the GitHub OAuth or Observe credential pair.

GitHub OAuth is omitted when credentials are absent instead of requiring dummy values.

### Readiness

Readiness previously ran `select 1`, which succeeds against an empty or incompatible database.

It now uses a short transaction-local statement timeout and verifies:

- Projection functions exist.
- The charge claim function exists.
- `sync_event`, `sync_backend`, and `sync_projection_charge` exist.
- Required projection columns exist.

Liveness remains database-independent. Readiness returns 503 while shutting down or when the projection schema is unavailable.

### Database pool errors

The production `pg` pool had no `error` listener. An idle client disconnect can emit an EventEmitter `error`, which becomes an uncaught exception without a listener.

Production now attaches a handler that logs the error and allows readiness to report the database unavailable instead of immediately terminating the process.

### AI throttling

The hosted AI controller previously bypassed all Nest throttling. It now has dedicated budgets:

- Dashboard assistant: 20 requests/minute.
- Résumé tailor: 10 requests/minute.
- Tracking is per authenticated user, or per IP for anonymous/local use.

Preflight remains unthrottled.

### Shutdown and logging

SIGTERM/SIGINT now:

1. Mark readiness down immediately.
2. Wait 500 ms for the load balancer to observe 503.
3. Close Nest and the Postgres pool.
4. Force-exit before an eight-second deadline.

Projection and charge workers stop scheduling new work and await any current run during module destruction.

Production logs use Nest's JSON logger with credential-field redaction. The Docker smoke test confirmed JSON output, `/health`, `/ready`, and clean SIGTERM handling.

### Docker and CI

The runtime image now installs production-only dependencies instead of shipping the full build/test dependency tree. It still uses a frozen lockfile, multi-stage build, non-root user, direct compiled entrypoint, and no baked secrets.

The root Node engine now reflects the actual runtime requirement: Node 22.22.1+.

`.github/workflows/backend.yml` adds a checked-in gate for:

- Frozen install.
- Nest lint.
- DB and isomorphic type checks.
- Isomorphic tests.
- Nest build.
- Nest unit tests.
- Full Nest E2E on PGBoxDB.
- Docker image build.

---

## Migration and rollout rationale

Migrations `0002` and `0003` are not merely additive schema changes. They introduce a new projection engine and cut over from the previous TypeScript projector.

A rolling deployment that lets old and new Nest versions run simultaneously can race the two projectors. The new advisory lock coordinates new harvesters, but it cannot coordinate with the deleted TypeScript implementation.

The deployment runbook therefore requires:

- A verified database backup.
- A rehearsal on production-like data.
- Appropriate lock/statement timeouts.
- A maintenance window or stopped old instances during projector cutover.
- Migration completion before the new image receives traffic.
- A rollback plan that includes a compatible database snapshot, not just an image rollback.

This is why the code is staging-ready but still needs an operational rehearsal before production.

---

## Verification evidence

The following checks passed after the remediation:

| Check                                        | Result                           |
| -------------------------------------------- | -------------------------------- |
| `pnpm --filter nest build`                   | Passed                           |
| `pnpm --filter nest lint`                    | Passed                           |
| `pnpm --filter nest test`                    | 57 tests passed                  |
| `pnpm --filter nest test:e2e`                | 125 tests passed across 35 files |
| `pnpm --filter @repo/isomorphic test`        | 7 tests passed                   |
| `pnpm --filter @repo/isomorphic check-types` | Passed                           |
| `pnpm --filter @repo/db check-types`         | Passed                           |
| `git diff --check`                           | Passed                           |
| Docker image build                           | Passed                           |
| Production container boot                    | Passed                           |
| `/health` with unavailable DB                | 200                              |
| `/ready` with unavailable DB                 | 503                              |
| SIGTERM container shutdown                   | Clean                            |

The E2E suite applies all committed Postgres migrations to disposable PGBoxDB databases. It now includes regression coverage for:

- Projection allowlist enforcement.
- Parent-scoped child rows.
- Child-before-parent retry.
- Concurrent harvester ordering.
- Contiguous `last_projected_seq`.
- Durable charge outbox processing.
- Concurrent wallet debits.
- CSRF behavior.
- Health/readiness behavior.
- AI throttling.
- Existing sync, admin, auth, credits, waitlist, public résumé, and legacy import flows.

---

## Remaining production checklist

1. Commit and push all staged, unstaged, and untracked changes.
2. Confirm the new GitHub Actions workflow passes on the exact release commit.
3. Rehearse migrations `0002`–`0004` against a production-like snapshot.
4. Verify backup restoration and image/database rollback together.
5. Configure production secrets and HTTPS origins in Secret Manager.
6. Set `CREDITS_ENABLED=true` if résumé charges are intended to be enforced.
7. Deploy to staging and run a real browser/auth/sync/projection/credit smoke test.
8. Monitor projection backlog, terminal failures, charge retries, wallet/ledger consistency, and readiness.
9. Link Observe or explicitly accept operating without APM.
10. Confirm load-balancer proxy behavior and per-user/IP rate-limit tracking in the deployed topology.

## Non-blocking follow-ups

These do not block the staging release but should be scheduled:

- Add periodic cleanup and an expiry index for `rate_limit_counter`.
- Review Better Auth's multi-instance rate-limit storage and trusted proxy configuration for the final platform topology.
- Consider a restrictive CSP or locally pinned Scalar asset for the agentic documentation page.
- Add production release identity to Observe if the platform does not provide a reliable revision variable.
- Continue reducing per-event catalog lookups if projection throughput becomes a measured bottleneck.

## Key implementation files

- `packages/db/src/postgres/migrations/0003_common_purple_man.sql`
- `packages/db/src/postgres/migrations/0004_orange_expediter.sql`
- `packages/db/src/postgres/schema/sync-schema.ts`
- `apps/nest/src/sync/event-log-harvester.ts`
- `apps/nest/src/sync/event-log-projection.service.ts`
- `apps/nest/src/sync/projection.worker.ts`
- `apps/nest/src/sync/projection-charge.service.ts`
- `apps/nest/src/admin/event-log/event-log-rebuild.service.ts`
- `apps/nest/src/admin/event-log/event-log-backup.service.ts`
- `apps/nest/src/credits/resume-credit-spend.service.ts`
- `apps/nest/src/auth/security/csrf.ts`
- `apps/nest/src/config/env.validation.ts`
- `apps/nest/src/health/readiness.service.ts`
- `apps/nest/Dockerfile`
- `.github/workflows/backend.yml`
- `docs/cloud-run-staging.md`
- `apps/nest/docs/projection.md`
