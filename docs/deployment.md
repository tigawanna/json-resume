# Deployment

Walkthrough from a local Nest `.env` to a live Gateway URL, then a web bundle
that points at that URL, then GitHub Actions so later pushes reuse the same
secrets. Firebase Console and rewrite rules: [Firebase](firebase.md). Pulumi
resource map: [infra/gcp/README.md](../infra/gcp/README.md)
(production Alchemy). Pulumi experiment:
[infra/experimental-gcp-pulumi/README.md](../infra/experimental-gcp-pulumi/README.md).

**No `pulumi up`, Scheduler enable, or production migration without explicit
approval.** Firebase-only auth is in code; staging/production cutover is not
done. Tick [First GCP apply](gcp-first-apply.md) before the first `pulumi up`.

Launch mode is **event-log-only**: `SYNC_PROJECTION_ENABLED=false` on Nest and
`VITE_SYNC_PROJECTION_ENABLED=false` on web. Leave `CREDITS_ENABLED` empty.
Do not enable compatibility projection casually (it starts pollers that want a
warm instance).

```text
1. Postgres + Nest env
2. Migrate
3. Build/push Nest image
4. Secret Manager + Pulumi (API Gateway + Cloud Run)
5. Copy gateway URL
6. Web env + Hosting build
7. Auth authorized domains
8. GitHub Actions secrets (and keep the workflows matching pnpm)
```

## 1. Prerequisites

- Node 22.22.1+, pnpm 10.27.0, Docker (images only), `gcloud`, Firebase CLI,
  ADC with permission to manage the GCP project.
- Billing account on the GCP project.
- Firebase project `mkulima-mdogo-92c1b` with providers and authorized domains
  from [Firebase](firebase.md).
- Reachable Postgres (staging empty DB is fine). Backup before migrate.
- Pulumi local backend passphrase in `~/.pulumi/ajr-passphrase` (not in git).

Only the API Gateway service account gets `roles/run.invoker` on Nest. Never
bind `allUsers`. The web app is **not** a Cloud Run service.

## 2. Nest environment and database

Copy `apps/nest/.env.example` → `apps/nest/.env`. Shell values win over the
file.

Local:

```ini
NODE_ENV=development
PORT=5040
POSTGRES_URL=postgresql://USER:PASS@127.0.0.1:5432/agentic_json_resume_nest
POSTGRES_POOL_MAX=2
SERVER_URL=http://localhost:5040
FRONTEND_URL=http://localhost:3040
SYNC_PROJECTION_ENABLED=false
CREDITS_ENABLED=
FIREBASE_PROJECT_ID=mkulima-mdogo-92c1b
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
```

Leave `GATEWAY_*` empty locally (direct Firebase bearer). Leave
`ADMIN_BYPASS_SECRET` empty outside explicit local admin tests.

Production/staging (Cloud Run, via Secret Manager + runtime env — not a committed
file):

| Required                        | Notes                                                                      |
| ------------------------------- | -------------------------------------------------------------------------- |
| `FIREBASE_PROJECT_ID`           | Same as the web config                                                     |
| `POSTGRES_URL`                  | Secret Manager                                                             |
| `SERVER_URL`                    | Public API origin (Gateway URL once DNS exists)                            |
| `FRONTEND_URL`                  | Public web origin (Hosting / custom domain)                                |
| `GATEWAY_BACKEND_AUDIENCE`      | Must match Gateway OpenAPI `jwtAudience` (default `https://cravfted-nest`) |
| `GATEWAY_SERVICE_ACCOUNT_EMAIL` | Gateway SA **email**, not a key file                                       |
| `NODE_ENV=production`           |                                                                            |
| `PORT=8080`                     | Cloud Run                                                                  |
| `POSTGRES_POOL_MAX=2`           |                                                                            |
| `SYNC_PROJECTION_ENABLED=false` | Event-log-only                                                             |

Unset: `FIREBASE_AUTH_EMULATOR_HOST`, `HOSTED_AI_ALLOW_ANONYMOUS`,
`BETTER_AUTH_*` (removed). Optional: both Observe keys or neither.

Migrate from a control-plane machine (the runtime image has no Drizzle CLI):

```bash
POSTGRES_URL="$POSTGRES_URL" pnpm --dir apps/nest db:migrate:postgres
```

Forward-only. Crossing `0002`/`0003`/`0004` needs a compatible snapshot, not
an image-only rollback. Rehearse with timeouts; treat `0003` as a projector
cutover if you ever turn projection on.

## 3. Build and publish the Nest image

From the repo root. Pulumi wants an **immutable digest**, not `:latest`.

```bash
export PROJECT_ID="your-gcp-project"
export REGION="europe-west3"
export REPO="cravfted"
export TAG="$(git rev-parse --short HEAD)"

gcloud auth configure-docker "$REGION-docker.pkg.dev"
docker build -f apps/nest/Dockerfile \
  -t "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/nest:$TAG" .
docker push "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/nest:$TAG"
```

Record the digest for `cravfted:nestImage`. Spend-guard image:

```bash
docker build -f infra/gcp/runtime/Dockerfile \
  -t "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/spend-guard:$TAG" infra/gcp/runtime
docker push "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/spend-guard:$TAG"
```

Bootstrap Artifact Registry once if `cravfted` does not exist (`infra/gcp/README.md`).

Local Cloud Run smoke (not Gateway): Floci + Auth emulator, then
`pnpm --filter @repo/experimental-gcp-pulumi emulator:deploy:nest`. See the
Pulumi experiment README. Production deploys use `pnpm --filter @repo/gcp alchemy:deploy`.

## 4. Secrets, OpenAPI, Pulumi

Store `POSTGRES_URL` (and optional GitHub/Observe pairs) in Secret Manager via
stdin/files. Grant the runtime SA access. Cloud Run uses **ADC** for Firebase
Admin — no service-account JSON in the container.

```bash
cp infra/experimental-gcp-pulumi/Pulumi.dev.yaml.example infra/experimental-gcp-pulumi/Pulumi.dev.yaml
# Fill real project, region, billing, image digests, secret names, Firebase ID.
# Never put secret values in Pulumi YAML.

pnpm --filter nest openapi:export
# cravfted:apiSpecPath: ./nest.openapi.json
# gcp:nestOpenApiPathPrefix: /api

pnpm gcp:pulumi preview --stack dev --non-interactive
# Explicit approval:
pnpm gcp:pulumi up --stack dev --non-interactive --yes
```

Replace every `dev` placeholder. Review `infra/experimental-gcp-pulumi/lib/api-gateway/policy.ts`
when public routes change. Keep `cravfted:schedulerPaused=true` and
`cravfted:compactionDryRun=true` until a dry-run and failure alerts exist.

Cloud Run: port 8080, `min=0`, max 2, concurrency 20, 1 vCPU / 512 MiB, pool 2,
startup and liveness on `/ready`. Ingress `all` (Gateway cannot call internal-only Run);
IAM still blocks stray `run.app` callers.

After apply, copy stack output **`gatewayUrl`**. That is `VITE_NEST_API_URL` and
the origin you put in `SERVER_URL` once DNS is ready. Do not give the browser
the raw `*.run.app` URL.

## 5. Web environment and Hosting

`apps/web/.env` for **local** only:

```ini
VITE_NEST_API_URL=http://localhost:5040
VITE_SYNC_PROJECTION_ENABLED=false
# VITE_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
```

Production build (do this on a machine whose `.env` is **not** localhost, or
export the vars so they override the file):

```bash
export VITE_NEST_API_URL="https://YOUR_GATEWAY_URL"   # no trailing slash
unset VITE_FIREBASE_AUTH_EMULATOR_HOST
export VITE_SYNC_PROJECTION_ENABLED=false

pnpm --dir apps/web build
# expect apps/web/.output/public/{index,privacy/index,terms/index,spa-shell/index}.html

firebase login
firebase use mkulima-mdogo-92c1b
firebase deploy --only hosting --project mkulima-mdogo-92c1b
```

Default Hosting URL: `https://mkulima-mdogo-92c1b.web.app` (and
`*.firebaseapp.com`). Put that origin in Nest `FRONTEND_URL`, Firebase
authorized domains, and email-action templates (`<origin>/auth/action`).

`pnpm --dir apps/web firebase:deploy` runs `prefirebase:deploy` → web build.
Still set `VITE_NEST_API_URL` first. A loopback origin in the bundle makes
every visitor hit **their** localhost (`ERR_CONNECTION_REFUSED`).

Do not mix `firebase deploy --only auth` into this step unless you intend to
push provider config.

## 6. GitHub Actions (smoother later pushes)

Workflows already in the repo:

- `.github/workflows/firebase-hosting-merge.yml` — push to `main` → live channel
- `.github/workflows/firebase-hosting-pull-request.yml` — PR preview channel
- `.github/workflows/alchemy-gcp.yml` — push to `main` (Nest/GCP paths) or
  **Run workflow** → product Alchemy stack via Workload Identity (no JSON key)

Full Alchemy bootstrap (WIF, `admin` profile, `pnpm gcp:github`, what each
command does, and the error that sits next to it): **[CI](ci.md)**.

Alchemy CI does **not** deploy a `pr-*` stage. Nest, Gateway, and the adopted
Postgres secret use **fixed GCP names**. A second stage would collide with
`live_dennis` or clone production. Destroy is not in the workflow.

The Hosting jobs **must** `pnpm --dir apps/web build` from the repo root. The
Firebase wizard’s `npm ci && npm run build` does not produce
`.output/public`.

### Repository secrets

GitHub → Settings → Secrets and variables → Actions, or from the repo root
(`origin` is `tigawanna/crafted`):

```bash
gh secret set VITE_NEST_API_URL --body 'https://YOUR_GATEWAY_URL'
# optional; omit or leave unset rather than an empty string
gh secret set VITE_SENTRY_DSN --body 'https://YOUR_URGENTRY_OR_SENTRY_DSN'
# JSON from Firebase Hosting GitHub connection; never commit
gh secret set FIREBASE_SERVICE_ACCOUNT_MKULIMA_MDOGO_92C1B < firebase-service-account.json

gh secret list
```

| Secret                                         | Used by        | Value                                                      |
| ---------------------------------------------- | -------------- | ---------------------------------------------------------- |
| `VITE_NEST_API_URL`                            | Hosting build  | Gateway origin from step 4 (`https://…`, no slash)         |
| `VITE_SENTRY_DSN`                              | Hosting build  | Optional                                                   |
| `FIREBASE_SERVICE_ACCOUNT_MKULIMA_MDOGO_92C1B` | Hosting deploy | JSON from Firebase Hosting GitHub connection; never commit |

Same command for later Hosting `VITE_*` if you add them to the workflow env:
`VITE_CREDITS_ENABLED` (`true`/`false`), `VITE_FIREBASE_ANALYTICS_ENABLED`
(`true`/`false`). `GITHUB_TOKEN` is provided by Actions; do not set it.

Do **not** set `VITE_FIREBASE_AUTH_EMULATOR_HOST` or `VITE_DESKTOP` in Actions.

When the Gateway URL changes: update `VITE_NEST_API_URL`, then push (or re-run
the Hosting workflow). Nest `FRONTEND_URL` / CORS must already include the
Hosting origin.

Connect Hosting in Firebase Console → Hosting → GitHub, or
`firebase init hosting:github --project mkulima-mdogo-92c1b`. Do not let the
wizard overwrite `firebase.json` `public` or the spa-shell rewrite.

After the first successful Hosting deploy, add `mkulima-mdogo-92c1b.web.app`,
`mkulima-mdogo-92c1b.firebaseapp.com`, the custom domain, and each preview
host (`<channel>--mkulima-mdogo-92c1b.web.app`) to Auth authorized domains.

This pipeline does **not** run Pulumi, migrate Postgres, or `firebase deploy
--only auth`.

### Alchemy GCP (Workload Identity)

Do not put a service-account JSON in GitHub. Walkthrough, including
`gh auth login` next to the commands that need it: **[CI](ci.md)**.

`stacks/github.ts` creates `cravfted-gh-actions`, grants deploy roles, binds
WIF for `tigawanna/crafted`, and writes Actions **variables** (not secrets):
`GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`, `GCP_PROJECT_ID`,
`ALCHEMY_STAGE` (`live_dennis`). The product workflow then deploys
`--stage live_dennis`. That apply still needs an explicit go-ahead.

## 7. Event-log compactor

Cloud Run Job `cravfted-event-log-compactor` (not the Nest HTTP service). Same Nest
image, command `node apps/nest/dist/jobs/event-log-compaction/main.js`, one
task, no retries, 300s, `POSTGRES_POOL_MAX=1`, `COMPACTION_DRY_RUN=true` first.
Cloud Scheduler `cravfted-weekly-compactor` starts paused. Details:
[Event log](event-log.md).

## 8. Prove it before production

Use the **gateway** URL.

1. `/health` OK, `/ready` 200. Direct `run.app` denied.
2. Bad/expired/wrong-project Firebase tokens never reach Nest. Forged
   user-info headers fail without a valid Google backend token.
3. Browser: sign up/in, résumé edit, sync across two sessions, waitlist,
   public résumé, CORS preflight from `FRONTEND_URL`.
4. Event-log-only: no new projected `resume` row; legacy import 503.
5. Production still needs explicit approval after staging + security review.
   Budgets are alerts, not hard caps. Recovery is a Firebase-only image or a
   forward fix — there is no Better Auth rollback.

## Cost (about 100 users)

Nest `min=0` / max 2 / concurrency 20 / 512 MiB. Pool cap 2. Weekly compaction
job. Web is static Hosting (plus whatever you pay for the Hosting plan).
Postgres, registry, and logs bill separately. The spend guard can scale Nest to
zero, pause compaction, and disable API Gateway; it cannot stop Hosting,
Postgres, or logging.

## Rollback

Roll Cloud Run revisions, not the event log. Restore a compatible DB snapshot
before crossing migrations `0002`–`0004`. Pause Scheduler before destructive
maintenance. Redeploy Hosting separately if `VITE_NEST_API_URL` or origins
change.
