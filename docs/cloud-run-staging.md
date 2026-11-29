# Cloud Run staging

Docker is the **final shipping gate only**. Routine development, migrations,
and automated tests do not use Docker: the dev server uses the native local
Postgres, and tests use PGBoxDB. See [README.md](../README.md#local-databases--read-this-before-running-tests).

## One-time setup

Skip any resource that already exists. The web runtime needs no database or
secret permissions.

```bash
export PROJECT_ID="your-gcp-project"
export REGION="us-central1"
export REPO="ajr"
export RUNTIME_SA="ajr-cloud-run@$PROJECT_ID.iam.gserviceaccount.com"
export WEB_SA="ajr-web@$PROJECT_ID.iam.gserviceaccount.com"

gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com cloudscheduler.googleapis.com \
  --project="$PROJECT_ID"

gcloud artifacts repositories create "$REPO" \
  --project="$PROJECT_ID" --location="$REGION" \
  --repository-format=docker

gcloud iam service-accounts create ajr-cloud-run \
  --project="$PROJECT_ID" --display-name="AJR Nest runtime"
gcloud iam service-accounts create ajr-web \
  --project="$PROJECT_ID" --display-name="AJR web runtime"
```

## Build

Run from the repository root. Authenticate Docker to Artifact Registry first.
`VITE_*` values are baked into the browser bundle, so the web image must be
rebuilt when the API or site origin changes.

```bash
export PROJECT_ID="your-gcp-project"
export REGION="us-central1"
export REPO="ajr"
export TAG="$(git rev-parse --short HEAD)"
export NEST_SERVICE="ajr-nest"
export WEB_SERVICE="ajr-web"
export RUNTIME_SA="ajr-cloud-run@$PROJECT_ID.iam.gserviceaccount.com"
export NEST_ORIGIN="https://api-staging.example.com"
export WEB_ORIGIN="https://staging.example.com"

gcloud auth configure-docker "$REGION-docker.pkg.dev"

docker build -f apps/nest/Dockerfile \
  -t "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/nest:$TAG" .
docker push "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/nest:$TAG"

docker build -f apps/web/Dockerfile \
  --build-arg VITE_API_ORIGIN="$NEST_ORIGIN" \
  --build-arg VITE_API_URL="$WEB_ORIGIN" \
  --build-arg VITE_SYNC_PROJECTION_ENABLED=false \
  -t "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/web:$TAG" .
docker push "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/web:$TAG"
```

Both Dockerfiles expect the repository root as their build context. If using
`docker build` directly, pass `-f apps/nest/Dockerfile .` or
`-f apps/web/Dockerfile .` from the root. The Nest build uses
`apps/nest/Dockerfile.dockerignore`, so `apps/web`, `apps/api`, `apps/aws`, and
`packages/ui` are excluded from its context and only `nest...` dependencies are
installed.

## Postgres

Use a reachable Postgres-compatible database (Neon for staging). Apply the
committed Drizzle migrations from a CI/control-plane job with Node 22.22.1+ and
the repository installed; the runtime image intentionally does not contain the
migration toolchain:

```bash
POSTGRES_URL="$POSTGRES_URL" pnpm --dir apps/nest db:migrate:postgres
```

Before migrating a populated database, take and verify a backup, rehearse the
migration on production-like data, and set a lock/statement timeout appropriate
for the event-log size. Treat `0003` as a projector cutover: stop old Nest
instances (or use a maintenance window) before enabling the SQL harvester so the
legacy TypeScript projector cannot race it. Roll back by redeploying the prior
image only after restoring a compatible database snapshot; do not run old code
against the new projection schema without a tested rollback plan.

## Environment variables and secrets

Nothing sensitive belongs in a Dockerfile, image layer, Git repository, or
Cloud Run plain environment variable. Store secrets in Secret Manager and grant
only the Cloud Run runtime service account access to them.

Use the deployment variables exported in the Build section above. Keep the same
shell for the whole release so the image tags, service names, and origins stay
in sync.

`NEST_ORIGIN` and `WEB_ORIGIN` are public HTTPS URLs, not secrets. The Nest
image reads them at runtime; the web image bakes `VITE_API_ORIGIN` and
`VITE_API_URL` at build time.

### Create the secrets

Use files or stdin so secret values do not end up in shell history. Create each
secret once, then add a new version when it changes:

```bash
printf '%s' "$POSTGRES_URL" | gcloud secrets create ajr-postgres-url \
  --data-file=- --project="$PROJECT_ID"

printf '%s' "$BETTER_AUTH_SECRET" | gcloud secrets create ajr-better-auth-secret \
  --data-file=- --project="$PROJECT_ID"
```

For an existing secret, add a version instead:

```bash
printf '%s' "$NEW_POSTGRES_URL" | gcloud secrets versions add ajr-postgres-url \
  --data-file=- --project="$PROJECT_ID"
```

Grant the runtime service account access:

```bash
for secret in ajr-postgres-url ajr-better-auth-secret; do
  gcloud secrets add-iam-policy-binding "$secret" \
    --project="$PROJECT_ID" \
    --member="serviceAccount:$RUNTIME_SA" \
    --role="roles/secretmanager.secretAccessor"
done
```

Optional credential pairs:

| Pair         | Secrets                                            | When to set                         |
| ------------ | -------------------------------------------------- | ----------------------------------- |
| GitHub OAuth | `ajr-github-client-id`, `ajr-github-client-secret` | Only when GitHub sign-in is enabled |
| Observe      | `ajr-observe-app-key`, `ajr-observe-app-secret`    | Only after linking Observe          |

Never set only one half of a pair; production environment validation rejects it.
If a feature is unused, omit both values entirely.

`SYNC_PROJECTION_ENABLED=false` is the launch default. Leave `CREDITS_ENABLED`
unset in event-log-only mode: production validation rejects credits without
compatibility projection. `CREDITS_START_AT`, if used later, is a plain ISO
timestamp. See `docs/event-log-only-deployment.md` for the feature matrix.

### Run migrations from CI or the control plane

The runtime image intentionally does not include the migration toolchain. Run
migrations from a job with Node 22.22.1+ and the repository installed, reading
the database URL directly from Secret Manager:

```bash
export POSTGRES_URL="$(gcloud secrets versions access latest \
  --secret=ajr-postgres-url --project="$PROJECT_ID")"
pnpm --dir apps/nest db:migrate:postgres
unset POSTGRES_URL
```

Complete migrations before routing traffic to the new image. For the projector
cutover in migration `0003`, stop old Nest instances or use a maintenance window
so the old TypeScript projector cannot race the new SQL harvester.

## Cloud Run deployment

### Nest service

```bash
export NEST_IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/nest:$TAG"

gcloud run deploy "$NEST_SERVICE" \
  --project="$PROJECT_ID" \
  --region="$REGION" \
  --image="$NEST_IMAGE" \
  --service-account="$RUNTIME_SA" \
  --allow-unauthenticated \
  --port=8080 \
  --min=0 \
  --max=3 \
  --concurrency=20 \
  --cpu=1 \
  --memory=512Mi \
  --set-env-vars="NODE_ENV=production,PORT=8080,POSTGRES_POOL_MAX=2,SERVER_URL=$NEST_ORIGIN,BETTER_AUTH_URL=$NEST_ORIGIN,FRONTEND_URL=$WEB_ORIGIN,BETTER_AUTH_TRUSTED_ORIGINS=$WEB_ORIGIN,SYNC_PROJECTION_ENABLED=false" \
  --set-secrets="POSTGRES_URL=ajr-postgres-url:latest,BETTER_AUTH_SECRET=ajr-better-auth-secret:latest"
```

Event-log-only mode disables both background projection and charge pollers, so
Nest can scale to zero. If compatibility projection is explicitly enabled, keep
one warm instance and unthrottled CPU or move those workers to separate jobs.
Compaction always runs as its own Cloud Run Job; see `docs/event-log-compaction.md`.

`--set-secrets` replaces the complete secret mapping. Include every secret the
service needs on each deployment. Use `--update-secrets` only when intentionally
adding, changing, or removing one mapping.

Optional additions to the command above:

```bash
# GitHub OAuth, only when both secrets exist and are granted
--set-secrets="POSTGRES_URL=ajr-postgres-url:latest,BETTER_AUTH_SECRET=ajr-better-auth-secret:latest,GITHUB_CLIENT_ID=ajr-github-client-id:latest,GITHUB_CLIENT_SECRET=ajr-github-client-secret:latest"

# Compatibility mode only; re-enables projection/credit pollers and needs warm CPU
--set-env-vars="NODE_ENV=production,PORT=8080,SERVER_URL=$NEST_ORIGIN,BETTER_AUTH_URL=$NEST_ORIGIN,FRONTEND_URL=$WEB_ORIGIN,BETTER_AUTH_TRUSTED_ORIGINS=$WEB_ORIGIN,SYNC_PROJECTION_ENABLED=true,CREDITS_ENABLED=true,CREDITS_START_AT=2026-01-01T00:00:00.000Z"
```

Observe credentials are passed through `--set-secrets`, not plain environment
variables.

Do **not** set `HOSTED_AI_ALLOW_ANONYMOUS`. It is rejected in production.

If the database is Cloud SQL rather than Neon, add the instance and use its
private IP or connector address in `POSTGRES_URL`. Do not use `localhost` or a
loopback address; production validation rejects them.

### Probes

Export the service definition, add probes, then replace it:

```bash
gcloud run services describe "$NEST_SERVICE" \
  --project="$PROJECT_ID" --region="$REGION" \
  --format=export > nest-service.yaml
```

Add these fields under `spec.template.spec.containers[0]`:

```yaml
startupProbe:
  httpGet:
    path: /health
    port: 8080
  initialDelaySeconds: 5
  periodSeconds: 5
  failureThreshold: 12
readinessProbe:
  httpGet:
    path: /ready
    port: 8080
  periodSeconds: 10
  failureThreshold: 3
livenessProbe:
  httpGet:
    path: /health
    port: 8080
  periodSeconds: 30
  failureThreshold: 3
```

Then apply it:

```bash
gcloud run services replace nest-service.yaml \
  --project="$PROJECT_ID" --region="$REGION"
```

Keep the Cloud Run termination grace period longer than the application's
500 ms drain plus shutdown time; the application force-exits after eight
seconds.

### Hosted AI

The browser calls `${VITE_API_ORIGIN}/api/ai/dashboard-assistant` and
`${VITE_API_ORIGIN}/api/ai/event-sourced-resume-tailor` directly with
`credentials: "include"`. `POST` requires an `Origin` header exactly equal to
`FRONTEND_URL`; preflight permits `Content-Type` and `X-Run-Id`. The user's
OpenRouter key and model travel in `forwardedProps` for each request. Nest does
not store them, execute tools, or read the database for these routes.

Do not set `HOSTED_AI_ALLOW_ANONYMOUS` in staging or production. It exists only
for desktop/local builds that intentionally allow key-based use without an
account. `/api/ai/chat-lab` remains a dev-only web route.

## Web

Build the web image only after `NEST_ORIGIN` is final, because `VITE_*` values
are compiled into the browser bundle:

```bash
export WEB_IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/web:$TAG"

docker build -f apps/web/Dockerfile \
  --build-arg VITE_API_ORIGIN="$NEST_ORIGIN" \
  --build-arg VITE_API_URL="$WEB_ORIGIN" \
  --build-arg VITE_SYNC_PROJECTION_ENABLED=false \
  -t "$WEB_IMAGE" .

docker push "$WEB_IMAGE"

gcloud run deploy "$WEB_SERVICE" \
  --project="$PROJECT_ID" \
  --region="$REGION" \
  --image="$WEB_IMAGE" \
  --service-account="$WEB_SA" \
  --allow-unauthenticated \
  --port=8080 \
  --min=0 \
  --max=3 \
  --concurrency=80 \
  --cpu=1 \
  --memory=512Mi \
  --set-env-vars="NODE_ENV=production,PORT=8080,HOST=0.0.0.0"
```

The web service reads no database secrets. Browser auth and product calls use
the `VITE_API_ORIGIN` compiled into the image. If `NEST_ORIGIN` changes, rebuild
and redeploy the web image; changing only the Nest service is not enough.

## Post-deploy smoke test

```bash
export NEST_URL="$(gcloud run services describe "$NEST_SERVICE" \
  --project="$PROJECT_ID" --region="$REGION" \
  --format='value(status.url)')"

curl --fail --silent --show-error "$NEST_URL/health"
curl --silent --show-error --output /dev/null --write-out '%{http_code}\n' "$NEST_URL/ready"
```

Expected output is `{"status":"ok"}` from `/health` and `200` from `/ready`.
In event-log-only mode `/ready` checks the canonical event tables. A `503` means
the database or required event schema is unavailable; do not route traffic to
that revision.

Verify CSRF rejection with an untrusted browser origin:

```bash
curl --silent --show-error --output /dev/null --write-out '%{http_code}\n' \
  -X POST \
  -H 'Origin: https://evil.example' \
  -H 'Content-Type: application/json' \
  -d '{}' \
  "$NEST_URL/api/waitlist"
```

Expected output is `403`.

Then exercise a real browser sign-in, résumé creation/editing, sync push/pull,
and one hosted AI request. In event-log-only mode, verify that no projected
`resume` row appears, legacy import/external agentic calls return 503, and the
admin projection action is hidden. Check Cloud Logging for pool errors and, once
scheduled, `event_log_compaction_failed`.

## Secret rotation

Add a new secret version and redeploy or update the service so Cloud Run resolves
`:latest` again:

```bash
printf '%s' "$NEW_BETTER_AUTH_SECRET" | \
  gcloud secrets versions add ajr-better-auth-secret \
    --data-file=- --project="$PROJECT_ID"

gcloud run services update "$NEST_SERVICE" \
  --project="$PROJECT_ID" --region="$REGION" \
  --set-secrets="POSTGRES_URL=ajr-postgres-url:latest,BETTER_AUTH_SECRET=ajr-better-auth-secret:latest"
```

Keep both credential members of optional pairs rotated together.

## Rollback

List revisions and shift traffic to the previous known-good revision:

```bash
gcloud run revisions list \
  --project="$PROJECT_ID" --region="$REGION" \
  --service="$NEST_SERVICE"

gcloud run services update-traffic "$NEST_SERVICE" \
  --project="$PROJECT_ID" --region="$REGION" \
  --to-revisions="PREVIOUS_REVISION=100"
```

Database migrations are forward-only. A rollback that crosses migration
`0002`/`0003` also requires restoring a compatible database snapshot. Never run
the old TypeScript projector against the new projection schema without a tested
migration rollback plan.

## Origin checklist

- `BETTER_AUTH_URL` is the Nest origin.
- `FRONTEND_URL` is the web origin.
- Nest trusted origins include the web origin.
- Better Auth production cookies remain `Secure; SameSite=None`.
- Kubb uses `${VITE_API_ORIGIN}/api`; Better Auth uses `${VITE_API_ORIGIN}/api/auth`.
- Browser AI requests send `Origin: $WEB_ORIGIN` and `X-Run-Id`; the web bundle's
  `VITE_API_ORIGIN` must match `$NEST_ORIGIN` exactly.
