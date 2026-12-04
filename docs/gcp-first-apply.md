# First GCP apply checklist

Tick these in order. Long-form: [Deployment](deployment.md),
[GCP Pulumi experiment](../infra/experimental-gcp-pulumi/README.md).
Production GCP is Alchemy in [infra/gcp](../infra/gcp/README.md).
Do not run `pulumi up` until the
**Before** `pulumi up` section is complete. Keep the weekly compactor paused
and dry-run on the first apply.

`gcloud auth login` is not enough. Pulumi uses Application Default Credentials.

## Before `pulumi up`

- [x] `gcloud auth application-default login`
- [x] `gcloud config set project YOUR_GCP_PROJECT`
- [x] `gcloud auth application-default set-quota-project cravfted`
- [x] Billing is on that GCP project
- [x] Passphrase file exists at `~/.pulumi/ajr-passphrase` (not in git). Pulumi scripts read it via `PULUMI_CONFIG_PASSPHRASE_FILE`. Check, then create only if missing (do not overwrite; losing it locks the stack secrets):

  ```bash
  test -f ~/.pulumi/ajr-passphrase && echo exists || echo missing
  mkdir -p ~/.pulumi
  test -f ~/.pulumi/ajr-passphrase || openssl rand -base64 32 > ~/.pulumi/ajr-passphrase
  chmod 600 ~/.pulumi/ajr-passphrase
  ```

- [x] Local Pulumi `dev` stack exists. From the **repo root** (`error: no stack named 'dev'` means this is missing):

  ```bash
  pnpm gcp:pulumi login --local
  pnpm gcp:pulumi stack ls
  pnpm gcp:pulumi stack init dev
  pnpm gcp:pulumi stack ls
  ```

  Skip `stack init` if `ls` already lists `dev`.

- [x] `cp infra/experimental-gcp-pulumi/Pulumi.dev.yaml.example infra/experimental-gcp-pulumi/Pulumi.dev.yaml` and fill:
  - [x] `gcp:project`
  - [x] `cravfted:firebaseProjectId` (`mkulima-mdogo-92c1b` unless you changed it)
  - [x] `cravfted:budgetBillingAccount`
  - [x] `cravfted:frontendUrl` (Hosting origin, e.g. `https://mkulima-mdogo-92c1b.web.app`)
  - [x] `cravfted:nestImage` digest (`@sha256:…`, not `:latest`). Check YAML, then from the **repo root** (registry must exist). Paste the `inspect` line into `cravfted:nestImage`. Done when `grep` shows a hex hash, not `REPLACE_WITH_DIGEST`.

    ```bash
    grep -E 'cravfted:nestImage:' infra/experimental-gcp-pulumi/Pulumi.dev.yaml
    export PROJECT_ID=cravfted REGION=europe-west3 REPO=cravfted
    export TAG="$(git rev-parse --short HEAD)"
    gcloud artifacts repositories describe cravfted --location="$REGION" --project="$PROJECT_ID"
    gcloud auth configure-docker "$REGION-docker.pkg.dev"
    docker build -f apps/nest/Dockerfile \
      -t "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/nest:$TAG" .
    docker push "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/nest:$TAG"
    docker inspect --format='{{index .RepoDigests 0}}' \
      "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/nest:$TAG"
    grep -E 'cravfted:nestImage:' infra/experimental-gcp-pulumi/Pulumi.dev.yaml
    ```

  - [x] `cravfted:spendGuardImage` digest (`@sha256:…`, not `:latest`). Same pattern; paste the `inspect` line into `cravfted:spendGuardImage`.

    ```bash
    grep -E 'cravfted:spendGuardImage:' infra/experimental-gcp-pulumi/Pulumi.dev.yaml
    export PROJECT_ID=cravfted REGION=europe-west3 REPO=cravfted
    export TAG="$(git rev-parse --short HEAD)"
    gcloud artifacts repositories describe cravfted --location="$REGION" --project="$PROJECT_ID"
    gcloud auth configure-docker "$REGION-docker.pkg.dev"
    docker build -f infra/gcp/runtime/Dockerfile \
      -t "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/spend-guard:$TAG" infra/gcp/runtime
    docker push "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/spend-guard:$TAG"
    docker inspect --format='{{index .RepoDigests 0}}' \
      "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/spend-guard:$TAG"
    grep -E 'cravfted:spendGuardImage:' infra/experimental-gcp-pulumi/Pulumi.dev.yaml
    ```

- [x] Artifact Registry repo `cravfted` exists in `europe-west3` (create + Pulumi import if needed).

  ```bash
  export PROJECT_ID=cravfted REGION=europe-west3
  gcloud artifacts repositories describe cravfted --location="$REGION" --project="$PROJECT_ID"
  # If not found:
  gcloud services enable artifactregistry.googleapis.com --project "$PROJECT_ID"
  gcloud artifacts repositories create cravfted --repository-format=docker \
    --location "$REGION" --project "$PROJECT_ID"
  pnpm gcp:pulumi import \
    gcp:artifactregistry/repository:Repository images \
    "projects/$PROJECT_ID/locations/$REGION/repositories/cravfted" --stack dev
  ```

- [x] Nest image built and pushed — same commands as `cravfted:nestImage` above. Tick this when `inspect` printed `@sha256:` and YAML no longer says `REPLACE_WITH_DIGEST`.
- [x] Spend-guard image built and pushed — same commands as `cravfted:spendGuardImage` above.

- [x] Secret Manager secret `cravfted-postgres-url` holds the real `POSTGRES_URL` (stdin/file, not Pulumi YAML).

  ```bash
  gcloud secrets describe cravfted-postgres-url --project=cravfted
  # If not found (do not echo the URL; stdin only):
  printf '%s' "$POSTGRES_URL" | gcloud secrets create cravfted-postgres-url \
    --data-file=- --project=cravfted
  # If it already exists and you need a new version:
  printf '%s' "$POSTGRES_URL" | gcloud secrets versions add cravfted-postgres-url \
    --data-file=- --project=cravfted
  ```

- [ ] Postgres is reachable from Cloud Run (public IP or your own path). Laptop migrate succeeding is not enough if the host is `127.0.0.1` or IP-allowlisted to your home only. The URL in Secret Manager must be a public (or VPC-connected) host with SSL.

  ```bash
  # Reject localhost. Then the same URL Cloud Run will use:
  python3 -c "import os,urllib.parse as u; h=u.urlparse(os.environ['POSTGRES_URL']).hostname; assert h not in ('127.0.0.1','localhost'), h; print(h)"
  POSTGRES_URL="$POSTGRES_URL" pnpm --dir apps/nest db:migrate:postgres
  ```

  True Cloud Run reachability is confirmed after Nest exists (service logs). Until then, Neon/Cloud SQL must allow connections from the public internet or from the Cloud Run VPC you configure.

- [x] Apply migrations from a laptop / control-plane machine (not Cloud Run; the Nest image has no Drizzle CLI). `--dir` is relative to the repo, so any cwd works. Do not put `POSTGRES_URL` in Pulumi YAML.

  ```bash
  POSTGRES_URL='postgresql://USER:PASS@HOST:5432/DBNAME' pnpm --dir apps/nest db:migrate:postgres
  ```

- [x] `cravfted:serverUrl` is some `https://…` placeholder (Gateway hostname does not exist yet)
- [x] `cravfted:schedulerPaused` is `true`
- [x] `cravfted:compactionDryRun` is `true`
- [x] Observe secret names left empty unless you want Observe
- [x] `cravfted:apiSpecPath` is `./nest.openapi.json` (`preview` / `up` run `openapi:export`)

## Apply

- [x] `pnpm gcp:pulumi preview --stack dev --non-interactive`
- [x] Review the plan (Nest IAM-private, no `allUsers` on `cravfted-nest`)
- [ ] `pnpm gcp:pulumi up --stack dev --non-interactive --yes` (only with explicit approval)

## After the first apply

- [ ] Copy stack output `gatewayUrl`
- [ ] Set `cravfted:serverUrl` to that origin (no trailing slash) and `pulumi up` again
- [ ] Recreate **only** `cravfted-gateway` with streaming (same API config):

```bash
PROJECT=$(pulumi config get gcp:project --cwd infra/experimental-gcp-pulumi --stack dev)
REGION=$(pulumi config get cravfted:gatewayRegion --cwd infra/experimental-gcp-pulumi --stack dev)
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
- [ ] Nest `FRONTEND_URL` / `cravfted:frontendUrl` matches the Hosting origin
- [ ] Firebase Auth authorized domains include Hosting + Gateway host if needed
- [ ] GitHub Actions `VITE_NEST_API_URL` secret matches the Gateway origin

Leave `cravfted:schedulerPaused=true` until a compaction dry-run has been run by hand.
