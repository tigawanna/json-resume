# CI

GitHub Actions deploys two different things. Hosting is the static web
app. Alchemy is Nest, API Gateway, jobs, and the spend guard on GCP.
This chapter is the laptop walkthrough that makes Alchemy CI work
**without a service-account JSON in GitHub**. Hosting secrets stay in
[Deployment](deployment.md).

Repo: `tigawanna/crafted`. GCP project: `cravfted`. Product Alchemy
stage: **`live_dennis`**. GitHub stack stage: **`ci`**. Package filter:
**`@repo/gcp`** (folder is `infra/gcp`; `pnpm --filter infra/gcp` never
matches).

Alchemy CI does **not** deploy `pr-*` stages and does **not** destroy
anything. Nest, Gateway, and the adopted Postgres secret use **fixed
GCP names**. A second stage would collide with `live_dennis` or clone
production. GitHub’s runner user is `runner`, so an unpinned stage would
be `live_runner`.

Run every command below from the **repo root** unless a step says
otherwise. Do not `alchemy destroy` from Actions.

## 1. Trust GitHub’s tokens in GCP

Workload Identity Federation lets a workflow trade its GitHub OIDC
token for a short-lived Google token. No JSON key is stored.

```bash
gcloud iam workload-identity-pools create github \
  --location=global --project=cravfted
```

Creates pool `github`. Google will only accept federated identities
that come through this pool.

```bash
gcloud iam workload-identity-pools providers create-oidc github \
  --location=global \
  --workload-identity-pool=github \
  --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository=='tigawanna/crafted'" \
  --project=cravfted
```

Creates OIDC provider `github` inside that pool. The attribute
condition is the lock: only this repository can impersonate later.

> **Already exists** (`ALREADY_EXISTS` / pool `github` present): skip
> both commands. List: `gcloud iam workload-identity-pools list --location=global --project=cravfted`.
>
> **`gcloud: command not found`**: install the Cloud SDK, then
> `gcloud auth login` and `gcloud config set project cravfted`.
>
> **Permission denied on IAM**: you need `iam.workloadIdentityPoolAdmin`
> (or Owner) on `cravfted`. The everyday `default` Alchemy profile is
> not enough if that gcloud user cannot create pools.

Done when both print `Created workload identity pool [github]` and
`Created workload identity pool provider [github]`, or when list
already shows them.

## 2. GitHub CLI (Alchemy writes Actions variables)

`stacks/github.ts` calls the GitHub API through Alchemy’s GitHub
provider. Locally that provider uses **`gh auth token`**.

```bash
gh auth status
```

You want a logged-in `tigawanna` that can set repository variables on
`tigawanna/crafted`.

> **`Failed to log in` / `token in default is invalid` / keyring
> timeout**:
>
> ```bash
> gh auth login -h github.com
> ```
>
> Use a token with `repo` (private repo variables). Then `gh auth status`
> again.
>
> **`gh: command not found`**: install GitHub CLI, then the login
> command above.

## 3. Alchemy `admin` profile

`default` is everyday Nest deploys (GCP only). `admin` is **only** for
`stacks/github.ts`: it must speak GCP **and** GitHub, and it can grant
project IAM. Creating `admin` does **not** reset `default`.

```bash
pnpm --filter @repo/gcp exec alchemy profile create admin
```

Makes an empty named profile. Expected: `Created profile 'admin'. Run
alchemy profile edit --profile admin to connect accounts.`

> **`ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL` / `Command "alchemy" not
> found`**: you ran `pnpm exec alchemy` from the monorepo root without
> `--filter`, or `--filter infra/gcp`. Use `--filter @repo/gcp` from
> root, or `cd infra/gcp` then `pnpm exec alchemy …`.
>
> **Profile already exists**: skip create. Go to `--add`.

```bash
pnpm --filter @repo/gcp exec alchemy profile edit --profile admin --add GCP
```

First-time GCP on **this** profile. Choose **gcloud login**, credentials
**default**, region **`europe-west3`** (not `us-central1`). Product Nest
and Artifact Registry live in `europe-west3`. Asking for a region is
not wiping `default`; `admin` was empty.

```bash
pnpm --filter @repo/gcp exec alchemy profile edit --profile admin --add GitHub
```

Choose **gh-cli**. Alchemy will call `gh auth token` at deploy time.

```bash
pnpm --filter @repo/gcp exec alchemy profile list
```

Expect:

```text
* default: GCP (gcloud)
- admin: GCP (gcloud), GitHub (gh-cli)
```

Optional: `pnpm --filter @repo/gcp exec alchemy profile show --profile admin`.

> **`admin    no providers`**: create succeeded, edit did not. Re-run
> the two `--add` commands.
>
> **`--add GitHub` fails talking to GitHub**: fix `gh` (step 2), then
> `--add GitHub` again.

## 4. Apply the GitHub stack (laptop, once)

Creates service account `cravfted-gh-actions`, project roles, WIF
binding `roles/iam.workloadIdentityUser` for `tigawanna/crafted`, and
four **repository variables** (plain text, not secrets). Stage is `ci`
so this state never mixes with Nest (`live_dennis`). The npm script
already passes `--profile admin --yes`.

```bash
pnpm gcp:github
```

That is `alchemy deploy --config stacks/github.ts --stage ci --profile admin --yes`.

> **`Invalid value for argument <config>: "--profile"` / `"--stage"` /
> Path does not exist `infra/gcp/--profile` or `…/--stage`**: pnpm
> forwarded a literal `--`. Do not pass `-- --stage` or `-- --profile`.
> `pnpm gcp:github` already pins `--profile admin`. Product CI sets
> `ALCHEMY_STAGE` in the job env.
>
> **GitHub 401 / 403 on `GitHub.Variable`**: `gh auth login -h github.com`
> (step 2), then `pnpm gcp:github` again. GCP resources may already be
> `no change`; variables still need a working `gh` token.
>
> **GCP IAM denied creating the SA or bindings**: the gcloud user on
> `admin` needs permission to create service accounts and set project
> IAM. Fix gcloud, re-run `pnpm gcp:github`.
>
> **Plan looks huge / wants to replace Nest**: wrong `--config` or
> `--stage`. Abort. Product stack is `alchemy.run.ts` / `live_dennis`.
> This command must say `stacks/github.ts` and `--stage ci`.

A good finish looks like: `Deployer-storage.admin` created or no-op,
other members no-op, stack output:

```text
repository: 'tigawanna/crafted'
deployerEmail: 'cravfted-gh-actions@cravfted.iam.gserviceaccount.com'
workloadIdentityProvider: 'projects/1039119674459/locations/global/workloadIdentityPools/github/providers/github'
productStage: 'live_dennis'
```

Re-running `pnpm gcp:github` is safe: it is idempotent.

```bash
gh variable list
```

Expect `ALCHEMY_STAGE=live_dennis`, `GCP_PROJECT_ID=cravfted`,
`GCP_SERVICE_ACCOUNT=cravfted-gh-actions@cravfted.iam.gserviceaccount.com`,
`GCP_WORKLOAD_IDENTITY_PROVIDER=projects/1039119674459/locations/global/workloadIdentityPools/github/providers/github`.

> **`gh variable list` empty or 401**: same as step 2, `gh auth login`.
> Variables can also be viewed in GitHub → Settings → Secrets and
> variables → Actions → **Variables**.

## 5. Product deploy from Actions

Workflow: `.github/workflows/alchemy-gcp.yml`. It checks out, installs
pnpm, exports Nest OpenAPI, federates to `cravfted-gh-actions`, logs
Docker into `europe-west3-docker.pkg.dev`, then:

`ALCHEMY_STAGE=live_dennis pnpm --filter @repo/gcp alchemy:deploy --yes --no-input`

Do **not** pass `-- --stage …` through pnpm. Extra `--` becomes Alchemy’s
`<config>` path (`infra/gcp/--stage`). Pin the stage with `$ALCHEMY_STAGE`.

That **is** a production GCP apply (images, Cloud Run, Gateway). Land
the workflow on `main` first. Then either **Actions → Alchemy GCP →
Run workflow**, or a push to `main` that touches `apps/nest/**`,
`infra/gcp/**`, the workflow file, or the lockfile.

> **`Set repository variable ALCHEMY_STAGE`**: step 4 did not stick.
> `pnpm gcp:github` then `gh variable list`.
>
> **This repo's live Alchemy stage is not named prod**: do not set
> `ALCHEMY_STAGE=prod`. Keep `live_dennis`.
>
> **`google-github-actions/auth` failed / Unable to federate**: pool
> provider missing (step 1), or `DeployerFromGitHub` missing (step 4),
> or the attribute condition is not `tigawanna/crafted`.
>
> **Alchemy `live_runner` / OwnedBySomeoneElse on `cravfted-nest`**:
> stage was not pinned. The workflow must use `vars.ALCHEMY_STAGE`.
> Stop. Do not destroy. Fix the variable and re-run.
>
> **`Cannot find module '@repo/event-log'` during Export Nest OpenAPI**:
> install used `--ignore-scripts`, so `packages/event-log/dist` was never
> built. The workflow must `pnpm --filter @repo/event-log... build` before
> `alchemy:gateway-spec`. `nest.openapi.json` is gitignored.
>
> **`gcloud auth print-access-token` / `USER_PROJECT_DENIED` /
> `roles/serviceusage.serviceUsageConsumer`**: Alchemy still shells out to
> gcloud. The deployer SA must consume APIs on `cravfted`. From the laptop
> (`admin` profile), apply the GitHub stack again, then re-run Actions:
>
> ```bash
> pnpm gcp:github
> ```
>
> Fast path (same binding, no Alchemy):
>
> ```bash
> gcloud projects add-iam-policy-binding cravfted \
>   --member='serviceAccount:cravfted-gh-actions@cravfted.iam.gserviceaccount.com' \
>   --role='roles/serviceusage.serviceUsageConsumer'
> ```
>
> **`Permission denied to enable service [apigateway.googleapis.com]`**:
> `FirebaseApiConfig` used to `gcloud services enable` on every apply. CI
> must not enable APIs (spend-guard may have disabled Gateway). The stack
> now only describes/creates the Gateway API. Enable APIs from a laptop if
> `apis describe` fails. Re-run Actions after that code is on `main`.

Do not add a destroy job. Do not point this workflow at `stacks/github.ts`.

## Hosting (separate)

`.github/workflows/firebase-hosting-merge.yml` and
`firebase-hosting-pull-request.yml` build the web app with
`pnpm --dir apps/web build` and deploy Firebase Hosting. They need
secrets `VITE_NEST_API_URL`, optional `VITE_SENTRY_DSN`, and
`FIREBASE_SERVICE_ACCOUNT_MKULIMA_MDOGO_92C1B`. Commands:
[Deployment §6](deployment.md#6-github-actions-smoother-later-pushes).
Those jobs do not run Alchemy.

## Files

| Path                                | Role                                |
| ----------------------------------- | ----------------------------------- |
| `infra/gcp/stacks/github.ts`        | Deployer SA, IAM, Actions variables |
| `infra/gcp/src/github/ci.ts`        | Repo, stage, WIF resource names     |
| `infra/gcp/alchemy.run.ts`          | Product stack (Nest / Gateway)      |
| `.github/workflows/alchemy-gcp.yml` | Product deploy from Actions         |
