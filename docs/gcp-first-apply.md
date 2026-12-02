# First GCP apply checklist

Tick these in order. Long-form: [Deployment](deployment.md),
[GCP Pulumi](../apps/gcp/README.md). Do not run `pulumi up` until the
**Before `pulumi up`** section is complete. Keep the weekly compactor paused
and dry-run on the first apply.

`gcloud auth login` is not enough. Pulumi uses Application Default Credentials.

## Before `pulumi up`

- [ ] `gcloud auth application-default login`
- [ ] `gcloud config set project YOUR_GCP_PROJECT`
- [ ] Billing is on that GCP project
- [ ] Passphrase file exists at `~/.pulumi/ajr-passphrase` (not in git)
- [ ] `cp apps/gcp/Pulumi.dev.yaml.example apps/gcp/Pulumi.dev.yaml` and fill:
  - [ ] `gcp:project`
  - [ ] `gcp:firebaseProjectId` (`mkulima-mdogo-92c1b` unless you changed it)
  - [ ] `gcp:budgetBillingAccount`
  - [ ] `gcp:frontendUrl` (Hosting origin, e.g. `https://mkulima-mdogo-92c1b.web.app`)
  - [ ] `gcp:nestImage` digest (`@sha256:…`, not `:latest`)
  - [ ] `gcp:spendGuardImage` digest (`@sha256:…`, not `:latest`)
- [ ] Artifact Registry repo `cravfted` exists in `europe-west3` (create + Pulumi import if needed)
- [ ] Nest image built and pushed (`apps/nest/Dockerfile`, region `europe-west3`)
- [ ] Spend-guard image built and pushed (`apps/gcp/runtime/Dockerfile`)
- [ ] Secret Manager secret `cravfted-postgres-url` holds the real `POSTGRES_URL` (stdin/file, not Pulumi YAML)
- [ ] Postgres is reachable from Cloud Run (public IP or your own path)
- [ ] `POSTGRES_URL='…' pnpm --dir apps/nest db:migrate:postgres`
- [ ] `gcp:serverUrl` is some `https://…` placeholder (Gateway hostname does not exist yet)
- [ ] `gcp:schedulerPaused` is `true`
- [ ] `gcp:compactionDryRun` is `true`
- [ ] Observe secret names left empty unless you want Observe
- [ ] `gcp:apiSpecPath` is `./nest.openapi.json` (`preview` / `up` run `openapi:export`)

## Apply

- [ ] `pnpm gcp:pulumi preview --stack dev --non-interactive`
- [ ] Review the plan (Nest IAM-private, no `allUsers` on `cravfted-nest`)
- [ ] `pnpm gcp:pulumi up --stack dev --non-interactive` (only with explicit approval)

## After the first apply

- [ ] Copy stack output `gatewayUrl`
- [ ] Set `gcp:serverUrl` to that origin (no trailing slash) and `pulumi up` again
- [ ] Recreate **only** `cravfted-gateway` with streaming (same API config):

```bash
PROJECT=$(pulumi config get gcp:project --cwd apps/gcp --stack dev)
REGION=$(pulumi config get gcp:gatewayRegion --cwd apps/gcp --stack dev)
gcloud config set project "$PROJECT"
CONFIG=$(gcloud api-gateway gateways describe cravfted-gateway --location="$REGION" \
  --format='value(apiConfig)')
gcloud api-gateway gateways delete cravfted-gateway --location="$REGION" --quiet
gcloud api-gateway gateways create cravfted-gateway \
  --location="$REGION" \
  --api=cravfted-api \
  --api-config="$CONFIG" \
  --display-name="CraVfted Gateway" \
  --enable-streaming
gcloud api-gateway gateways describe cravfted-gateway --location="$REGION" \
  --format='yaml(defaultHostname,effectiveStreamingMode)'
```

- [ ] `effectiveStreamingMode` is `EFFECTIVE_STREAMING_MODE_ENABLED`
- [ ] Copy the **new** `defaultHostname` (streaming hostname shape)
- [ ] `pnpm gcp:pulumi refresh --stack dev --non-interactive --yes`
- [ ] Set `VITE_NEST_API_URL` to `https://<defaultHostname>` (no trailing slash)
- [ ] Build and deploy Hosting (`docs/deployment.md` §5)
- [ ] Nest `FRONTEND_URL` / `gcp:frontendUrl` matches the Hosting origin
- [ ] Firebase Auth authorized domains include Hosting + Gateway host if needed
- [ ] GitHub Actions `VITE_NEST_API_URL` secret matches the Gateway origin

Leave `gcp:schedulerPaused=true` until a compaction dry-run has been run by hand.
