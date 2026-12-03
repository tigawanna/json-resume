# `@repo/gcp-alchemy`

Live deploy log for product Nest on GCP with Alchemy. We are still in the
storm (Gateway, compaction, spend-guard not applied). Keep new lessons
**here** until the topology is boring; then split a how-to-deploy doc.

Paper-cut order is below. Pre-product Function experiments:
[baby-steps.md](./baby-steps.md) — do not copy that Function into product.

```sh
# Docker on, gcloud logged in, secret version on cravfted-postgres-url
pnpm alchemy:deploy
# nestUrl from the printout — do not hardcode the run.app host
curl "$NEST_URL/health"   # { "status": "ok" }
curl "$NEST_URL/ready"    # 503 until Postgres is real
```

Stack: `alchemy.run.ts` — `GCP.state()` + `GCP.providers()` +
`Docker.providers()`, `nestImage` then `NestApi`. State:
`gs://alchemy-state-cravfted/`. Image context is the **repo root**
(`apps/nest/Dockerfile`). Same stack name updates. Destroy wipes Run,
registry, SAs, and the **adopted** Postgres secret.

## Cut 1 (landed 2026-12-03) — Nest HTTP only

`cravfted-nest`, Artifact Registry `nest/api:latest`,
`invokerIamDisabled: true` so curl works without a Gateway. Probe
`GET /health` on 8080 (no DB).

| Resource          | Alchemy id             | GCP                                 |
| ----------------- | ---------------------- | ----------------------------------- |
| Artifact Registry | `Images`               | `nest` (Docker)                     |
| Image build/push  | `NestImage`            | laptop Docker, repo-root context    |
| Runtime SA        | `NestRuntime`          | Cloud Run identity                  |
| Secret            | `PostgresUrl`          | adopt `cravfted-postgres-url`       |
| Accessor          | `NestReadsPostgresUrl` | `secretAccessor` for the runtime SA |
| Cloud Run         | `NestApi`              | `cravfted-nest`                     |

Adopt the secret with `adopt(true)` on that resource only — not
`alchemy deploy --adopt`. Empty `latest` still refuses Cloud Run.
Production env rejects localhost Postgres URLs.

### Env that boots (`src/services/nest-api.ts`)

Cloud Run injects `PORT`. Nest production schema still requires Gateway
fields **before listen**, even with no API Gateway yet.

| Name                            | Value                                               |
| ------------------------------- | --------------------------------------------------- |
| `NODE_ENV`                      | `production`                                        |
| `FIREBASE_PROJECT_ID`           | `mkulima-mdogo-92c1b`                               |
| `SYNC_PROJECTION_ENABLED`       | `false`                                             |
| `POSTGRES_POOL_MAX`             | `2`                                                 |
| `GATEWAY_BACKEND_AUDIENCE`      | `https://cravfted-nest`                             |
| `GATEWAY_SERVICE_ACCOUNT_EMAIL` | `cravfted-gateway@cravfted.iam.gserviceaccount.com` |
| `SERVER_URL`                    | HTTPS non-loopback (placeholder until Gateway URL)  |
| `FRONTEND_URL`                  | public web origin                                   |
| `POSTGRES_URL`                  | Secret Manager `latest`                             |

`ports: [{ containerPort: 8080 }]`. Do **not** put `PORT` in Cloud Run
`env`. Dockerfile `ENV PORT=8080` is image env — that is fine.

`GATEWAY_*` is an **inbound trust allowlist**, not Nest calling Gateway.
The hop is still Gateway → Nest (`run.invoker` / InvokeService). Nest
only checks: if a request claims to be a Gateway hop (Google ID token +
`X-Apigateway-Api-Userinfo`), which SA and `aud` to believe. Cut 1
stamps placeholders so production validation can start; cut 2 must match
the real Gateway SA and `jwtAudience`.

### What we got wrong

| Symptom                                                                              | Bad assumption                         | Reality                                                                                                                                |
| ------------------------------------------------------------------------------------ | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `Transport error` GET GCS `alchemy-state-cravfted` + OTEL `otel.alchemy.run` timeout | Stack or bucket is broken              | **Network.** OTEL is telemetry only. Planning never applied. Bucket already existed. Retry when `storage.googleapis.com` is reachable. |
| `BadRequest` reserved env `PORT`                                                     | Nest needs `PORT=8080` in the Run spec | Cloud Run **owns** `PORT`. Spec env must not set it.                                                                                   |
| `StateStoreError` GCS lock lost mid-run                                              | Separate state corruption              | **Follow-on.** NestApi already failed; `NestImage` ran ~19m; lock TTL expired. Wait or drop the lock, deploy again.                    |
| `OperationFailed` startup probe                                                      | Image / probe / Postgres               | Nest **exit(1)** before listen. Logs: `GATEWAY_BACKEND_AUDIENCE` and `GATEWAY_SERVICE_ACCOUNT_EMAIL` required in production.           |

Probe logs (not Alchemy stderr):

```sh
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="cravfted-nest"' \
  --project=cravfted --limit=30 \
  --format='value(timestamp,severity,textPayload,jsonPayload.message)'
```

Also remember from landing (still true):

- Docker/`gcloud` only in files the **stack** imports — never in a
  Function/class that re-runs at container boot.
- Secret **version** before Cloud Run `secretKeyRef`.
- Do not put `GCP.Function` in `alchemy.run.ts` as the product JWT door.

## Cut 2 — Google API Gateway + Firebase JWT

Default-deny OpenAPI (`apps/gcp/lib/api-gateway/policy.ts` +
`transformOpenApi`). Gateway in **europe-west1**. Nest IAM **on**; only
Gateway SA `run.invoker`. Unsigned calls die at Gateway except public
ops (`/health`, `/ready`, docs, waitlist POST, public resume GET).

Gateway checks iss/aud/exp/signature. **Not** custom claims (`premium`).
Nest still does roles/waitlist/credits.

Alchemy has `ApisConfig` only — expect **gcloud** for Api + Gateway +
`--enable-streaming`. Then `VITE_NEST_API_URL` = Gateway URL. Keep
`GATEWAY_*` already on Nest; they must match. Drop
`invokerIamDisabled`. Do not reintroduce `GCP.Function` as the JWT
front door.

## Cut 3 — Event-log compaction

Cloud Run **Job** (same Nest image, compaction entrypoint) + weekly
Scheduler, paused, dry-run. Not a sidecar on the HTTP service.

Reuse `nestSecrets` / `PostgresUrl` — do not create another secret.
New SA + `grantPostgresAccessor({ id: "CompactorReadsPostgresUrl", … })`
and `postgresUrlEnv` on the job container. Scheduler SA gets
`run.invoker` on the **job**, not `secretAccessor`.

## Cut 4 — Spend-guard / budget

Pulumi `lib/spend-guard` + `runtime/`. After Nest + JWT Gateway are boring.
