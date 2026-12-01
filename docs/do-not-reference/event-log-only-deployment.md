> **ARCHIVED — DO NOT USE FOR CURRENT WORK.** Superseded by
> [`docs/firebase.md`](../firebase.md) and [`docs/deployment.md`](../deployment.md).
> Kept only for provenance. Do not follow this file for architecture, env vars, or deploy steps.

# Event-log-only deployment plan

> **Auth migration note:** the launch topology and event-log decisions remain
> active. Cookie-auth guidance is superseded by
> `docs/firebase-auth-gcp-migration.md`; do not revive archived Cloudflare plans.

## Launch decision

Deploy the current product with the Postgres event log as the only authoritative
résumé/library store. Keep the materialized tables, schema, SQL functions, and
migration history in place, but do not update them during normal writes.

| Capability                                   | Launch behavior                                    |
| -------------------------------------------- | -------------------------------------------------- |
| Browser local collections and OPFS           | Unchanged                                          |
| `POST /api/sync/events`                      | Append only; no projection call                    |
| `GET /api/sync/events`                       | Replay from the canonical log                      |
| Public résumé snapshots                      | Unchanged; directly stored, not a sync projection  |
| Credits                                      | Disabled; charging currently depends on projection |
| Legacy import API/buttons                    | Disabled with 503 / hidden                         |
| External agentic REST/RPC                    | Disabled with 503                                  |
| Admin projected-table writes/rebuild/restore | Disabled                                           |
| Admin event browser and squash               | Available                                          |
| Scheduled compaction                         | Weekly Cloud Run Job, seven-day retention          |

Compatibility mode remains available with `SYNC_PROJECTION_ENABLED=true` and
`VITE_SYNC_PROJECTION_ENABLED=true`. Do not enable it casually: it re-enables the
2-second projection poller and 1-second credit poller, which require a warm,
unthrottled API instance.

## Today's order of work

1. **Make a release commit.** Review the existing staged/unstaged/untracked work,
   especially migrations `0002`–`0004`, env validation, and CI. `main` does not
   contain the current Nest backend; deploy from the intended release branch.
2. **Run the release gate on that exact commit.** Targeted checks avoid building
   the stale AWS/CDK workspace:

   ```bash
   pnpm install --frozen-lockfile --ignore-scripts
   pnpm --filter @repo/db build
   pnpm --filter @repo/isomorphic build
   pnpm --filter @repo/event-log build
   pnpm --filter @repo/event-log test
   pnpm --filter @repo/isomorphic test
   pnpm --filter nest test
   pnpm --dir apps/nest exec tsc --noEmit
   pnpm --dir apps/nest test:e2e
   pnpm --filter web test
   pnpm --filter web check-types
   pnpm --filter nest build
   VITE_NEST_API_URL="$NEST_ORIGIN" \
     VITE_SYNC_PROJECTION_ENABLED=false pnpm --filter web build
   ```

3. **Provision an empty staging Postgres database.** Apply all migrations from a
   control-plane/CI environment. Verify backups and record the migration head.
4. **Allocate HTTPS origins under one registrable domain.** Prefer
   `staging.example.com` and `api-staging.example.com`; cross-site cookie behavior
   is safer than unrelated `vercel.app` / `run.app` origins.
5. **Build and deploy web + Nest containers.** Keep `SYNC_PROJECTION_ENABLED=false`,
   leave `CREDITS_ENABLED` unset, and build the web bundle with
   `VITE_SYNC_PROJECTION_ENABLED=false`. Exact commands are in
   `docs/nestjs/cloud-run-staging.md`.
6. **Smoke-test the real browser path.** Sign up/in, create/edit a résumé, verify
   push/pull across two sessions, confirm `/ready` is 200, confirm legacy import
   and external agentic calls return 503, and verify no `resume` row is created
   for a newly synced résumé.
7. **Run compaction dry-run, then schedule it.** Follow
   `docs/nestjs/event-log-compaction.md`. Keep the scheduler paused until the dry-run
   result and failure alert are verified.
8. **Only then open public signups.** Keep a single test account for the first
   staging deployment; fix local OPFS account namespacing before multi-user
   public use.

## Cost guardrails for roughly 100 users

- **Web:** `min=0`, `max=3`, concurrency 80, 512 MiB, one region.
- **Nest:** event-only mode has no background pollers, so use `min=0`, `max=3`,
  concurrency 20, 512 MiB. Do not pay for always-on CPU at launch.
- **Database:** `POSTGRES_POOL_MAX=2`; worst-case API pool is 6 connections, plus
  one for the job and migrations. Use a small non-HA staging database, autosuspend,
  backups, and a connection cap. Database cost is separate from Cloud Run.
- **Compaction:** one weekly task, 512 MiB, 300-second hard timeout, 120-second
  internal budget, no automatic retries.
- **AI:** user-supplied OpenRouter key; no server model secret or usage bill.
- **Observability:** omit Nest Observe unless subscribed. Use Cloud Logging with
  bounded retention; do not point production at the local Urgentry example DSN.
- **Registry/logs:** delete old image tags and cap log retention.
- **Billing:** warning and hard budget alerts; labels for environment, service,
  and owner. Review actual spend after the first week.

Cloud Run's free tier and Cloud Scheduler's three included jobs make this topology
appropriate for a portfolio-grade launch. Managed Postgres, storage, backups,
and image registry usage can still bill separately.

## Explicit non-goals for today

- No Cloudflare Worker, D1, or Durable Object deployment. Those designs are
  archived under `docs/do-not-reference/`; the active target is GCP.
- No eager per-user table materialization.
- No credit charging until it has a durable event-log-native outbox path.
- No external agentic reads until they are served from an event snapshot or an
  explicitly provisioned premium read model.
- No rewrite of legacy import into log folding today.
- No removal of tables or historical migrations.

## Rollback

Roll back the Cloud Run revision, not the source of truth. Compaction only removes
replay-redundant history, but a database backup is still required before the first
enforced run. Crossing migrations `0002`–`0004` requires a compatible database
snapshot; an image-only rollback is not sufficient.
