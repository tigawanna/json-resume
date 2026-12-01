# Event-log compaction

## Decision

Compaction is a **server event-log squash**, not the device/library merge proposal
endpoint. It runs weekly from a **Cloud Run Job** and calls Postgres directly.
It does not bootstrap Nest, start an HTTP server, require auth secrets, or call
the legacy Hono cron routes.

The code is split by responsibility:

| Path                                                            | Role                                                                     |
| --------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `packages/event-log/`                                           | Framework-free Drizzle/Postgres domain service and pure planning helpers |
| `apps/nest/src/sync/compaction/event-log-compaction.service.ts` | Thin Nest adapter for the admin manual/dry-run action                    |
| `apps/nest/src/jobs/event-log-compaction/main.ts`               | Standalone Node entrypoint for Cloud Run                                 |
| `packages/isomorphic/src/sync/squash-plan.ts`                   | Pure replay-safety planner shared with other sync tooling                |

No new app is needed today. The job reuses the Nest image and overrides its
command, so there is one artifact to version and roll back.

## What is compacted

For each `(user_id, collection_id, key)` row history:

- keep the latest delete tombstone, or
- keep the latest validated full snapshot, or
- if the latest event is a partial update, keep its full anchor and every later
  partial update.

A browser snapshot is recognized by matching `payload.id === key` plus numeric
`createdAt` and `updatedAt`. Normal `event-sourced-collection` writes carry full
rows. Legacy/custom partial updates take the conservative path. Reset and other
`__*` protocol markers are always retained.

An alternative candidate finder — group the log by payload id and select
chains with more than one update, with no `sync_squash_state` — is documented
in [payload-id discovery](event-log-compaction-payload-discovery.md). It is
not what the job runs today.

Only events older than the retention cutoff are removed. The latest replay-safe
snapshot/tombstone is retained even when it is old. Sequence gaps are safe because
clients pull by `global_seq > cursor`.

## Safety and database load

- One short transaction per user, never one global maintenance transaction.
- `pg_try_advisory_xact_lock_shared('ajr:event-log')` excludes destructive admin
  maintenance but allows ordinary pushes for other users.
- `pg_try_advisory_xact_lock('ajr:user:<id>')` serializes that user's push,
  sequence assignment, and squash. A busy user is skipped instead of waited on.
- Push uses the same lock order and an exclusive per-user lock, preventing
  `global_seq N+1` from committing before `N`.
- Defaults: 100 users, 5,000 new events per user, 500-row delete chunks, and a
  120-second internal budget inside a 300-second Cloud Run task timeout.
- `sync_squash_state.squashed_through_seq` advances only through expired events.
  A partial-update suffix without its loaded anchor stops the checkpoint; the
  next pass loads bounded history to recover that context.
- Delete and checkpoint commit atomically. Retries are idempotent.
- In compatibility projection mode, unprojected/failed events are pinned. In
  event-only mode projection columns are ignored.

This does not make Postgres lock-free. It bounds locks to one user and avoids
long table locks. Other users continue to push while a user is compacted.

## Local run

```bash
pnpm --filter @repo/event-log build
pnpm --filter nest build
POSTGRES_URL="$POSTGRES_URL" COMPACTION_DRY_RUN=true \
  node apps/nest/dist/jobs/event-log-compaction/main.js
```

The job needs only `POSTGRES_URL`. `POSTGRES_POOL_MAX` defaults to 1.

| Variable                         | Default              |
| -------------------------------- | -------------------- |
| `COMPACTION_RETENTION_MS`        | `604800000` (7 days) |
| `COMPACTION_DRY_RUN`             | `false`              |
| `COMPACTION_MAX_USERS`           | `100`                |
| `COMPACTION_MAX_EVENTS_PER_USER` | `5000`               |
| `COMPACTION_TIME_BUDGET_MS`      | `120000`             |

## Cloud Run Job

Use the same region, Artifact Registry image, and Postgres secret as Nest. Give
the job its own runtime service account with access only to the Postgres secret.

```bash
export PROJECT_ID="your-gcp-project"
export REGION="us-central1"
export NEST_IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/ajr/nest:$TAG"
export COMPACTION_JOB="ajr-event-log-compaction"
export COMPACTION_SA="ajr-compaction@$PROJECT_ID.iam.gserviceaccount.com"
export SCHEDULER_SA="ajr-scheduler@$PROJECT_ID.iam.gserviceaccount.com"

gcloud iam service-accounts create ajr-compaction \
  --project="$PROJECT_ID" --display-name="AJR compaction runtime"
gcloud iam service-accounts create ajr-scheduler \
  --project="$PROJECT_ID" --display-name="AJR compaction scheduler"
gcloud secrets add-iam-policy-binding ajr-postgres-url \
  --project="$PROJECT_ID" \
  --member="serviceAccount:$COMPACTION_SA" \
  --role="roles/secretmanager.secretAccessor"

gcloud run jobs create "$COMPACTION_JOB" \
  --project="$PROJECT_ID" --region="$REGION" \
  --image="$NEST_IMAGE" \
  --service-account="$COMPACTION_SA" \
  --command=node \
  --args=apps/nest/dist/jobs/event-log-compaction/main.js \
  --set-env-vars="NODE_ENV=production,POSTGRES_POOL_MAX=1,COMPACTION_RETENTION_MS=604800000,COMPACTION_DRY_RUN=true" \
  --set-secrets="POSTGRES_URL=ajr-postgres-url:latest" \
  --tasks=1 --parallelism=1 --max-retries=0 \
  --task-timeout=300s --cpu=1 --memory=512Mi

gcloud run jobs execute "$COMPACTION_JOB" \
  --project="$PROJECT_ID" --region="$REGION" --wait
```

Inspect the JSON log, then enforce deletion:

```bash
gcloud run jobs update "$COMPACTION_JOB" \
  --project="$PROJECT_ID" --region="$REGION" \
  --update-env-vars=COMPACTION_DRY_RUN=false
```

Schedule only after the dry-run is understood:

```bash
gcloud run jobs add-iam-policy-binding "$COMPACTION_JOB" \
  --project="$PROJECT_ID" --region="$REGION" \
  --member="serviceAccount:$SCHEDULER_SA" --role="roles/run.invoker"

gcloud scheduler jobs create http ajr-event-log-compaction-weekly \
  --project="$PROJECT_ID" --location="$REGION" \
  --schedule="30 3 * * 1" --time-zone="Etc/UTC" \
  --uri="https://run.googleapis.com/v2/projects/$PROJECT_ID/locations/$REGION/jobs/$COMPACTION_JOB:run" \
  --http-method=POST \
  --oauth-service-account-email="$SCHEDULER_SA" \
  --oauth-token-scope="https://www.googleapis.com/auth/cloud-platform" \
  --attempt-deadline=60s
```

Scheduler acceptance is not job success. Alert on Cloud Run execution failures
and the `event_log_compaction_failed` log event.

## Cost controls

A weekly five-minute job at 1 vCPU / 512 MiB is approximately 300 vCPU-seconds
and 150 GiB-seconds per execution. Cloud Run's documented job free tier is
342,857 vCPU-seconds and 642,857 GiB-seconds per month in us-central1, so this
schedule is designed to remain inside that allowance. Cloud Scheduler includes
three jobs per billing account; paused jobs still count. Database compute,
storage, backups, and log ingestion are separate costs.

Start with `max-retries=0`, one task, a 512 MiB cap, bounded log retention, and a
monthly budget alert. Move to nightly only if measured event growth requires it.
