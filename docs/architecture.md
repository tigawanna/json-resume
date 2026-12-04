# Technical architecture

> **Runtime status (2026-11-30):** web and Nest are Firebase-only; Better Auth is
> gone. Production GCP is Alchemy in `infra/gcp`. Pulumi exists in
> `infra/experimental-gcp-pulumi` but is not
> deployed or proven in staging. Production cutover is not authorized. See
> [Firebase](firebase.md), [Deployment](deployment.md), and
> [Event log](event-log.md).

CraVfted is a JSON résumé workbench. The browser is the product. Nest, Firebase,
and Postgres exist so a signed-in user can sync, talk to a hosted LLM, and
export — not so the UI can exist at all.

## Why this shape

This is not a long-running server we can pack with traffic. Nest is meant to
run on **Cloud Run**: scale toward zero, pay when it is up. The database we
point at in the cloud is **serverless too** (Neon today). Auth storms, junk
JWTs, and anonymous probing would wake Cloud Run, which would wake the
database, which we pay for by usage. We are not trying to absorb that before
we have scale.

**Firebase Auth** takes identity off our instance. We could have used another
IdP; Firebase is on GCP and **API Gateway can verify the Firebase JWT**
(signature, issuer, audience, expiry) and drop garbage before it ever invokes
Cloud Run. Nest still authorizes claims, bans, and entitlements from Postgres.
Gateway does not. Direct `run.app` stays IAM-locked to the gateway service
account. Auth details: [Firebase](firebase.md).

**Local-first event sourcing** takes product data off the instance. The client
keeps an event log, materializes its own tables (TanStack DB + OPFS), and
keeps working if Nest, Gateway, and Postgres are gone. A user can copy JSON,
paste it elsewhere, or park a backup on Google Drive and restore on another
device. They are not locked to our platform. Sync and hosted AI still need
Nest; editing does not. See [Event log](event-log.md).

## Local-first and the event log

Mutations append full-row events (`insert` / `update` / `delete`). That is
what TanStack DB writes; we kept it on purpose. Full payloads make
**compaction** cheap: for one entity, keep the create (or last snapshot) and
the latest update, delete the in-between updates. Two rows instead of a chain
that can drift toward twenty. We send whole objects, not patches, so squash
does not have to reconstruct state from diffs.

The server log (`sync_event`) is authoritative for anyone who turns **Managed
sync** on. Launch mode does not project SQL `resume` tables
(`SYNC_PROJECTION_ENABLED=false`). Compaction is a Cloud Run Job talking to
Postgres, not Nest on the request path.

Per-user volume is expected to stay small: even a heavy user is on the order
of **~100 résumés**, which compaction and a single `sync_event` table can
hold. We revisit that only if logs and metrics show more data, stranger
write patterns, or a shape we did not budget for.

If a single Postgres table ever hurts: DynamoDB-style per-user partitions, or
a range-partitioned Postgres, are the scale story — not the runtime today.

## Frontend

Firebase Hosting serves a **static landing** (`/`, plus legal pages) and an
**SPA shell** for everything else. It is not a Cloud Run service. `VITE_*` is
baked at build time. Product API calls go to `VITE_NEST_API_URL` with a
Firebase bearer token; no cookies, no second auth provider.

Hosted LLM chat on the web runs **on Nest**. That needs a signed-in account,
and in practice a **pro/entitlement** path, because we pay for orchestration
on Cloud Run. Provider keys are forwarded per request and not stored. Tools
still execute in the browser against local collections.

Web product surfaces: [direction](web/direction.md).

## Nest and GCP

```text
Browser (SPA + local event log)
  Firebase Auth (identity, most abuse stays here)
        │  ID token
        ▼
API Gateway — verify Firebase JWT, reject junk
        │  Google backend token + userinfo header
        ▼
Cloud Run / Nest  — claims, bans, sync append, hosted AI
        │
        ▼
Serverless Postgres (Neon) — user, entitlements, sync_event
```

Local/dev skips Gateway: Nest verifies the Firebase ID token itself.

All product HTTP is under `/api` except `/health` and `/ready`. OpenAPI from
Nest; Kubb client in `apps/web/src/services/nest/generated`.
`HOSTED_AI_ALLOW_ANONYMOUS` is desktop/local only.

## If we outgrow this

Not a commitment. We look at **metrics, logs, and history** first: request
shape, cold starts, DB wake cost, bytes per user, and whether junk is still
reaching Nest after Gateway.

Serverless (Cloud Run + Neon) is the right default for **spotty** traffic.
If traffic becomes **predictable**, the next step is usually still Cloud Run:
set **minimum instances to 1** (or a small floor). That absorbs a lot of
steady load without owning VMs. A longer-running VM plus always-on Postgres,
a load balancer, and horizontal scale is the option when we know we have a
fixed-enough user base and a stable pattern — not the first move.

Junk will eventually get through any JWT gate. Then we **mark and ignore**
bad sources (Cloud Armor on GCP, the AWS WAF/Shield equivalent) so the
priced bucket is not the first thing that gets hit.

We are comfortable on **either** cloud:

- **Stay on GCP:** Gateway + Cloud Run + Neon now; later min instances,
  AlloyDB or provisioned Postgres, Cloud Armor, a load balancer if we leave
  scale-to-zero.
- **AWS:** same client contract, DynamoDB for the per-user log, Lambda or
  long-run compute, their gateway and WAF at the edge.

The client contract does not change: full-row events, local materialization,
Firebase (or equivalent) identity in front of the API.

## Repository

| Path                                      | Role                                 |
| ----------------------------------------- | ------------------------------------ |
| `apps/web`                                | UI, routes, local collections, PDF   |
| `apps/nest`                               | Auth mapping, sync, admin, hosted AI |
| `infra/gcp`                               | **Production GCP** (Alchemy)         |
| `infra/experimental-gcp-pulumi`           | Experiment: Pulumi topology sketch   |
| `apps/api` / `infra/experimental-aws-cdk` | Legacy Hono + CDK experiment         |
| `packages/event-log`                      | Compaction, checkpoints, locks       |
| `packages/db`                             | Drizzle schema and migrations        |
| `packages/isomorphic`                     | Shared tools, schemas, sync planner  |

`POSTGRES_URL` is the only application database URL. Dev uses native Postgres
`agentic_json_resume_nest`. Tests use PGBoxDB (`testing` skill). Do not point
E2E at the native database.

Deploy walkthrough: [Deployment](deployment.md). No GCP deploy, scheduled job,
or production cutover without explicit approval.
